const jwt = require("jsonwebtoken");
const User = require("../models/user.model");
const UserLoginLog = require("../models/userLoginLog.model");

// In-memory cache to throttle lastActiveAt writes (at most once every 2 minutes per user)
const lastActiveCache = new Map();

const isAuth = async (
  req,
  res,
  next
) => {
  try {
    const authHeader =
      req.headers.authorization;

    if (
      !authHeader ||
      !authHeader.startsWith(
        "Bearer "
      )
    ) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const token =
      authHeader.split(" ")[1];

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    if (decoded.role !== "USER") {
      return res.status(403).json({
        success: false,
        message: "User access only",
      });
    }

    req.user = decoded;

    // Background activity tracker: throttled to once every 2 minutes per user
    const now = Date.now();
    const lastUpdate = lastActiveCache.get(decoded.id) || 0;
    if (now - lastUpdate > 2 * 60 * 1000) {
      lastActiveCache.set(decoded.id, now);
      if (lastActiveCache.size > 5000) {
        lastActiveCache.clear();
      }

      // Fire & forget update
      const nowDate = new Date(now);
      User.findByIdAndUpdate(decoded.id, { lastActiveAt: nowDate }).catch(() => {});
      UserLoginLog.findOne({ userId: decoded.id })
        .sort({ loginAt: -1 })
        .then((log) => {
          if (log) {
            log.lastActiveAt = nowDate;
            log.sessionDurationSec = Math.max(
              0,
              Math.round((now - new Date(log.loginAt).getTime()) / 1000)
            );
            return log.save();
          }
        })
        .catch(() => {});
    }

    next();

  } catch (error) {
    console.error(
      "Auth Middleware Error:",
      error.message
    );

    return res.status(401).json({
      success: false,
      message:
        "Invalid or expired token",
    });
  }
};

module.exports = { isAuth };