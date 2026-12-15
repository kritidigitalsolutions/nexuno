const jwt = require("jsonwebtoken");

const OTP = require("../models/user.otp.model");
const User = require("../models/user.model");
const UserLoginLog = require("../models/userLoginLog.model");

const { admin } = require("../config/firebase");
const { OAuth2Client } = require("google-auth-library");

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const axios = require("axios");

// ========================================
// FORMAT INDIAN PHONE
// ========================================
const formatIndianPhone = (phone) => {
  const cleaned = String(phone || "").replace(
    /\D/g,
    ""
  );

  if (cleaned.length === 10) {
    return "+91" + cleaned;
  }

  if (
    cleaned.length === 12 &&
    cleaned.startsWith("91")
  ) {
    return "+" + cleaned;
  }

  return phone || "";
};

const DUMMY_OTP_CODE = "123456";

// 15 Dedicated Test Accounts for Bank Auditing & Testing (+ Master Dummy Phone)
const DUMMY_OTP_PHONES = new Set([
  "+919999999999",
  ...Array.from({ length: 15 }, (_, i) => `+9199999000${String(i + 1).padStart(2, "0")}`),
]);

const isDummyOtpPhone = (phone) => {
  if (!phone) return false;
  const formatted = formatIndianPhone(phone);
  return DUMMY_OTP_PHONES.has(formatted) || DUMMY_OTP_PHONES.has(phone);
};
// ========================================
// SEND SMS
// ========================================
const sendSMS = async (phone, otp) => {
  try {
    const message =
      process.env.SMS_GH_OTP_TEXT.replace(
        "{{otp}}",
        otp
      );

    const response = await axios.get(
      "https://www.smsgatewayhub.com/api/mt/SendSMS",
      {
        params: {
          APIKey:
            process.env.SMS_GH_API_KEY,

          senderid:
            process.env.SMS_GH_SENDER_ID,

          channel: "2",

          DCS: 0,

          flashsms: 0,

          number: phone.replace(
            "+91",
            ""
          ),

          text: message,

          route:
            process.env.SMS_GH_ROUTE,

          EntityId:
            process.env.SMS_GH_ENTITY_ID,

          dlttemplateid:
            process.env.SMS_GH_DLT_TEMPLATE_ID,
        },
      }
    );

    console.log(
      "SMS RESPONSE:",
      response.data
    );

    return true;
  } catch (error) {
    console.error(
      "SMS ERROR:",
      error.response?.data ||
        error.message
    );

    return false;
  }
};

// ========================================
// RECORD USER LOGIN & AUDIT LOG
// ========================================
const recordUserLogin = async (user, req, authProvider = "PHONE") => {
  try {
    const now = new Date();
    user.lastLoginAt = now;
    user.lastActiveAt = now;
    user.loginCount = (user.loginCount || 0) + 1;
    await user.save();

    const clientIp =
      req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
      req.socket?.remoteAddress ||
      "";
    const userAgent = req.headers["user-agent"] || "";
    const isWeb =
      req.headers["origin"] ||
      req.headers["referer"] ||
      (userAgent && userAgent.includes("Mozilla") && !userAgent.includes("okhttp") && !userAgent.includes("Dart"));
    const device = req.headers["x-platform"] || (isWeb ? "website" : "app");

    await UserLoginLog.create({
      userId: user._id,
      name: user.name || "User",
      phone: user.phone || "",
      email: user.email || "",
      authProvider,
      device,
      ipAddress: clientIp,
      userAgent,
      loginAt: now,
      lastActiveAt: now,
      sessionDurationSec: 0,
    });
  } catch (err) {
    console.error("recordUserLogin error:", err.message);
  }
};

// ========================================
// GENERATE USER TOKEN
// ========================================
const generateUserToken = (user) => {
  return jwt.sign(
    {
      id: user._id,
      role: user.role,
    },
    process.env.JWT_SECRET,
    {
      expiresIn:
        process.env.JWT_EXPIRE || "7d",

      issuer: "roccoplay",
      audience: "roccoplay-app",
    }
  );
};

// ========================================
// SEND OTP
// ========================================
exports.sendOTP = async (req, res) => {
  try {
    const { phone } = req.body;

    if (!phone) {
      return res.status(400).json({
        success: false,
        message: "Phone is required",
      });
    }

    const normalizedPhone =
      formatIndianPhone(phone);

    // indian mobile validation
    const phoneRegex =
      /^\+91[6-9]\d{9}$/;

    if (
      !phoneRegex.test(normalizedPhone)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Enter valid Indian mobile number",
      });
    }

    const isDummyPhone =
      isDummyOtpPhone(normalizedPhone);

    // rate limit
    if (!isDummyPhone) {
      const recentOtp =
        await OTP.findOne({
          phone: normalizedPhone,
          createdAt: {
            $gt: new Date(
              Date.now() - 60 * 1000
            ),
          },
        });

      if (recentOtp) {
        return res.status(429).json({
          success: false,
          message:
            "Please wait before requesting another OTP",
        });
      }
    }

    const otp = isDummyPhone
      ? DUMMY_OTP_CODE
      : Math.floor(
          100000 + Math.random() * 900000
        ).toString();

    if (isDummyPhone) {
      await User.updateOne(
        { phone: normalizedPhone },
        {
          $setOnInsert: {
            phone: normalizedPhone,
            role: "USER",
            profileComplete: true,
            name: "HDFC Test User",
          },
        },
        { upsert: true }
      );
    } else {
      // remove old otp
      await OTP.deleteMany({
        phone: normalizedPhone,
      });

      // save new otp
      await OTP.create({
        phone: normalizedPhone,
        otp,
        expiresAt: new Date(
          Date.now() + 5 * 60 * 1000
        ),
      });
    }

    // check if user exists
    const user = await User.findOne({
      phone: normalizedPhone,
    });

    if (user && user.isBlocked) {
      return res.status(403).json({
        success: false,
        message: "Your account has been blocked. Please contact support.",
      });
    }

    const isNewUser =
      !user || !user.profileComplete;

    // console otp
 const smsSent =
  isDummyPhone ||
  (await sendSMS(
    normalizedPhone,
    otp
  ));

if (!smsSent) {
  return res.status(500).json({
    success: false,
    message:
      "Failed to send OTP",
  });
}

console.log(
  `📱 OTP sent to ${normalizedPhone}`
);

    return res.status(200).json({
      success: true,
      message:
        "OTP sent successfully",
      isNewUser,
      ...(isDummyPhone && { otp }),
    });

  } catch (error) {
    console.error(
      "SEND OTP ERROR:",
      error
    );

    return res.status(500).json({
      success: false,
      message: "Failed to generate OTP",
    });
  }
};


// ========================================
// VERIFY OTP
// ========================================
exports.verifyOtp = async (req, res) => {
  try {
    const { phone, otp } = req.body;

    if (!phone || !otp) {
      return res.status(400).json({
        success: false,
        message:
          "Phone and OTP are required",
      });
    }

    const normalizedPhone =
      formatIndianPhone(phone);

    const normalizedOtp = String(
      otp
    ).trim();

    const isDummyOtp =
      isDummyOtpPhone(normalizedPhone) &&
      normalizedOtp === DUMMY_OTP_CODE;

    const otpRecord = isDummyOtp
      ? null
      : await OTP.findOne({
        phone: normalizedPhone,
        otp: normalizedOtp,
        expiresAt: {
          $gt: new Date(),
        },
      }).sort({
        createdAt: -1,
      });

    // wrong otp
    if (!isDummyOtp && !otpRecord) {
      const existing =
        await OTP.findOne({
          phone: normalizedPhone,
          expiresAt: {
            $gt: new Date(),
          },
        });

      if (existing) {
        existing.attempts =
          (existing.attempts || 0) + 1;

        await existing.save();

        if (existing.attempts >= 5) {
          await OTP.deleteOne({
            _id: existing._id,
          });

          return res.status(429).json({
            success: false,
            message:
              "Too many wrong attempts. Request new OTP.",
          });
        }
      }

      return res.status(400).json({
        success: false,
        message:
          "Invalid or expired OTP",
      });
    }

    // delete otp after success
    if (otpRecord) {
      await OTP.deleteOne({
        _id: otpRecord._id,
      });
    }

    // check user
    let user = await User.findOne({
      phone: normalizedPhone,
    });

    if (user && user.isBlocked) {
      return res.status(403).json({
        success: false,
        message: "Your account has been blocked. Please contact support.",
      });
    }

    // create user automatically
    if (!user) {
      user = await User.create({
        phone: normalizedPhone,
        role: "USER",
        profileComplete: isDummyOtp ? true : false,
        name: isDummyOtp ? "HDFC Test User" : "User",
      });
    }

    const rawFcmToken =
      req.body.fcmToken || req.body.token;

    const normalizedFcmToken =
      typeof rawFcmToken === "string"
        ? rawFcmToken.trim()
        : "";

    if (normalizedFcmToken) {
      await User.updateMany(
        {
          _id: { $ne: user._id },
          fcmToken: normalizedFcmToken,
        },
        {
          $unset: {
            fcmToken: "",
            fcmTokenUpdatedAt: "",
          },
        }
      );

      user.fcmToken = normalizedFcmToken;
      user.fcmTokenUpdatedAt = new Date();

      await user.save();
    }

    // Record login timestamp & audit history for monitoring
    await recordUserLogin(user, req, "PHONE");

    // generate token
    const token =
      generateUserToken(user);

    const isNewUser = !user.profileComplete;

    return res.status(200).json({
      success: true,
      message:
        "OTP verified successfully",

      token,
      isNewUser,

      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        profileImage:
          user.profileImage,
        profileComplete:
          user.profileComplete,
        role: user.role,
      },
    });

  } catch (error) {
    console.error(
      "VERIFY OTP ERROR:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "Verification failed",
    });
  }
};

// ========================================
// GOOGLE LOGIN
// ========================================
exports.googleLogin = async (req, res) => {
  try {
    const { idToken, token, fcmToken } = req.body;

    if (!idToken && !token) {
      return res.status(400).json({
        success: false,
        message: "Google ID token is required",
      });
    }

    let uid;
    let email;
    let name;
    let picture;

    if (idToken) {
      if (!process.env.GOOGLE_CLIENT_ID) {
        return res.status(500).json({
          success: false,
          message: "Google client ID is not configured",
        });
      }

      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: process.env.GOOGLE_CLIENT_ID,
      });

      const payload = ticket.getPayload();

      uid = payload.sub;
      email = payload.email;
      name = payload.name;
      picture = payload.picture;
    } else {
      // Backward compatibility for Firebase Auth clients.
      const decodedToken = await admin.auth().verifyIdToken(token);

      uid = decodedToken.uid;
      email = decodedToken.email;
      name = decodedToken.name;
      picture = decodedToken.picture;
    }

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Google account email not found",
      });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Find existing user by Google UID or by Email
    let user = await User.findOne({
      $or: [
        { googleId: uid },
        { email: normalizedEmail }
      ]
    });

    if (user && user.isBlocked) {
      return res.status(403).json({
        success: false,
        message: "Your account has been blocked. Please contact support.",
      });
    }

    let isNewUser = false;

    // Create new user if not exists
    if (!user) {
      isNewUser = true;

      // We generate a highly unique temporary/placeholder phone string using UID and random characters
      // to guarantee uniqueness and avoid duplicate key errors on the unique phone index.
      const uniqueSuffix = Math.random().toString(36).substring(2, 8);
      const tempPhone = `google_${uid.substring(0, 10)}_${uniqueSuffix}`;

      user = await User.create({
        name: name || "User",
        email: normalizedEmail,
        profileImage: picture || "",
        googleId: uid,
        authProvider: "GOOGLE",
        profileComplete: true,
        phone: tempPhone,
      });
    } else {
      // If the user exists but hasn't linked Google credentials yet, link them!
      let updated = false;
      if (!user.googleId) {
        user.googleId = uid;
        updated = true;
      }
      if (user.authProvider !== "GOOGLE") {
        user.authProvider = "GOOGLE";
        updated = true;
      }
      if (updated) {
        await user.save();
      }
    }

    // Save FCM Token & disassociate it from any other users to prevent duplicate alerts
    if (fcmToken && typeof fcmToken === "string") {
      const normalizedFcmToken = fcmToken.trim();
      if (normalizedFcmToken) {
        await User.updateMany(
          {
            _id: { $ne: user._id },
            fcmToken: normalizedFcmToken,
          },
          {
            $unset: {
              fcmToken: "",
              fcmTokenUpdatedAt: "",
            },
          }
        );

        user.fcmToken = normalizedFcmToken;
        user.fcmTokenUpdatedAt = new Date();
        await user.save();
      }
    }

    // Record login timestamp & audit history for monitoring
    await recordUserLogin(user, req, "GOOGLE");

    // Generate JWT
    const appToken = generateUserToken(user);

    return res.status(200).json({
      success: true,
      message: "Google login successful",
      token: appToken,
      isNewUser,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        profileImage: user.profileImage,
        role: user.role,
      },
    });

  } catch (error) {
    console.error("GOOGLE LOGIN ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Google login failed",
    });
  }
};

// ========================================
// LOGOUT
// ========================================
exports.logout = async (req, res) => {
  try {
    const userId = req.user?.id;
    if (userId) {
      const now = new Date();
      // Clear the device token so this device stops receiving this user's
      // push notifications after logout (e.g. when another person uses it).
      await User.findByIdAndUpdate(userId, {
        lastActiveAt: now,
        fcmToken: "",
        fcmTokenUpdatedAt: null,
      });
      const lastLog = await UserLoginLog.findOne({ userId }).sort({ loginAt: -1 });
      if (lastLog) {
        lastLog.lastActiveAt = now;
        lastLog.sessionDurationSec = Math.max(
          0,
          Math.round((now.getTime() - lastLog.loginAt.getTime()) / 1000)
        );
        await lastLog.save();
      }
    }
    return res.status(200).json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error) {
    console.error("LOGOUT ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Logout failed",
    });
  }
};
