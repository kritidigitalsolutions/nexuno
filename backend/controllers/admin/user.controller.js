const User = require("../../models/user.model");
const UserLoginLog = require("../../models/userLoginLog.model");
const Subscription = require("../../models/subscription.model");
const Watchlist = require("../../models/watchlist.model");
const Rating = require("../../models/rating.model");
const Interaction = require("../../models/interaction.model");
const Notification = require("../../models/notification.model");
const Voucher = require("../../models/voucher.model");
const Movie = require("../../models/movie.model");
const Series = require("../../models/series.model");
const Reel = require("../../models/reel.model");
const UserOtp = require("../../models/user.otp.model");
const { getIstDateRanges, IST_OFFSET_MS } = require("../../utils/date.helper");


// ========================================
// GET ALL USERS
// ========================================
exports.getAllUsers = async (
    req,
    res
) => {
    try {
        const users = await User.aggregate([
            {
                $lookup: {
                    from: "subscriptions",
                    let: { userId: "$_id" },
                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $and: [
                                        { $eq: ["$user", "$$userId"] },
                                        { $eq: ["$status", "active"] },
                                        { $gte: ["$endDate", new Date()] }
                                    ]
                                }
                            }
                        }
                    ],
                    as: "activeSubs"
                }
            },
            {
                $addFields: {
                    isSubscriber: { $gt: [{ $size: "$activeSubs" }, 0] }
                }
            },
            {
                $project: {
                    activeSubs: 0,
                    __v: 0
                }
            },
            {
                $sort: { createdAt: -1 }
            }
        ]);

        const enrichedUsers = users.map((u) => {
            const lastLoginAt = u.lastLoginAt || u.updatedAt || u.createdAt;
            const lastActiveAt = u.lastActiveAt || lastLoginAt;
            const isOnline = Boolean(
                lastActiveAt && (Date.now() - new Date(lastActiveAt).getTime() < 5 * 60 * 1000)
            );
            return {
                ...u,
                lastLoginAt,
                lastActiveAt,
                isOnline,
            };
        });

        const onlineCount = enrichedUsers.filter((u) => u.isOnline).length;

        res.status(200).json({
            success: true,
            count: enrichedUsers.length,
            onlineCount,
            users: enrichedUsers,
        });

    } catch (error) {
        console.error(
            "Get Users Error:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};


// ========================================
// GET SINGLE USER
// ========================================
exports.getSingleUser = async (
    req,
    res
) => {
    try {
        const user = await User.findById(
            req.params.id
        ).select("-__v");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        res.status(200).json({
            success: true,
            user,
        });

    } catch (error) {
        console.error(
            "Get Single User Error:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};


// ========================================
// DELETE USER
// ========================================
exports.deleteUser = async (
    req,
    res
) => {
    try {
        const userId = req.params.id;
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        // Cascade delete user data from other collections
        await Promise.all([
            Subscription.deleteMany({ user: userId }),
            Watchlist.deleteMany({ user: userId }),
            Rating.deleteMany({ user: userId }),
            Interaction.deleteMany({ user: userId }),
            Notification.deleteMany({ targetUser: userId }),
            Notification.updateMany({}, { $pull: { readBy: { user: userId }, deletedBy: { user: userId } } }),
            Voucher.updateMany({ usedBy: userId }, { $set: { isUsed: false, usedBy: null } }),
            Movie.updateMany({}, { $pull: { likes: userId, dislikes: userId } }),
            Series.updateMany({}, { $pull: { likes: userId, dislikes: userId } }),
            UserLoginLog.deleteMany({ userId: user._id }),
            user.phone ? UserOtp.deleteMany({ phone: user.phone }) : null,
            // Remove the user's reel likes and keep the like counter in sync
            Reel.updateMany(
                { $or: [{ likedBy: user._id }, { likedByDevices: String(userId) }] },
                {
                    $pull: { likedBy: user._id, likedByDevices: String(userId) },
                    $inc: { "stats.likes": -1 },
                }
            ),
        ]);
        await Reel.updateMany({ "stats.likes": { $lt: 0 } }, { $set: { "stats.likes": 0 } });

        await User.findByIdAndDelete(userId);

        res.status(200).json({
            success: true,
            message: "User deleted successfully",
        });

    } catch (error) {
        console.error(
            "Delete User Error:",
            error
        );

        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

exports.getRegistrationStats = async (req, res) => {
    try {
        const { startOfToday, startOfTomorrow, startOfYesterday } = getIstDateRanges();

        const [todayCount, yesterdayCount, totalCount] = await Promise.all([
            User.countDocuments({ createdAt: { $gte: startOfToday, $lt: startOfTomorrow } }),
            User.countDocuments({ createdAt: { $gte: startOfYesterday, $lt: startOfToday } }),
            User.countDocuments({}),
        ]);

        res.status(200).json({
            success: true,
            data: {
                todayRegistration: todayCount,
                yesterdayRegistration: yesterdayCount,
                totalRegistration: totalCount,
            },
        });
    } catch (error) {
        console.error("Get Registration Stats Error:", error);
        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

exports.getUserGrowth = async (req, res) => {
    try {
        const daysOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        const growthData = [];
        const { startOfToday } = getIstDateRanges();

        // Loop for the last 7 days (including today)
        for (let i = 6; i >= 0; i--) {
            const d = new Date(startOfToday.getTime() - i * 24 * 60 * 60 * 1000);
            const nextD = new Date(d.getTime() + 24 * 60 * 60 * 1000);

            const count = await User.countDocuments({
                createdAt: { $gte: d, $lt: nextD },
            });

            const dIST = new Date(d.getTime() + IST_OFFSET_MS);
            growthData.push({
                day: daysOfWeek[dIST.getUTCDay()],
                users: count,
            });
        }

        res.status(200).json({
            success: true,
            data: growthData,
        });
    } catch (error) {
        console.error("Get User Growth Error:", error);
        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// Helper: Format phone number
const formatIndianPhone = (phone) => {
    const cleaned = String(phone).replace(/\D/g, "");
    if (cleaned.length === 10) {
        return "+91" + cleaned;
    }
    if (cleaned.length === 12 && cleaned.startsWith("91")) {
        return "+" + cleaned;
    }
    return phone;
};

// ========================================
// CREATE USER
// ========================================
exports.createUser = async (req, res) => {
    try {
        const { name, email, phone, role } = req.body;

        if (!phone) {
            return res.status(400).json({
                success: false,
                message: "Phone number is required",
            });
        }

        const formattedPhone = formatIndianPhone(phone);

        // Check unique phone
        const existingPhone = await User.findOne({ phone: formattedPhone });
        if (existingPhone) {
            return res.status(400).json({
                success: false,
                message: "Phone number already in use",
            });
        }

        // Check unique email if provided
        if (email) {
            const trimmedEmail = email.trim().toLowerCase();
            const existingEmail = await User.findOne({ email: trimmedEmail });
            if (existingEmail) {
                return res.status(400).json({
                    success: false,
                    message: "Email already in use",
                });
            }
        }

        // Handle profile image upload
        let profileImage = "";
        if (req.file) {
            profileImage = req.file.path.replace(/\\/g, "/");
        } else if (req.files && req.files.length > 0) {
            const file = req.files.find(f => f.fieldname === "profileImage") || req.files[0];
            profileImage = file.path.replace(/\\/g, "/");
        }

        const newUser = await User.create({
            name: name || "User",
            email: email ? email.trim().toLowerCase() : undefined,
            phone: formattedPhone,
            role: role || "USER",
            profileImage,
            profileComplete: true,
        });

        res.status(201).json({
            success: true,
            message: "User created successfully",
            user: newUser,
        });
    } catch (error) {
        console.error("Create User Error:", error);
        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// ========================================
// UPDATE USER
// ========================================
exports.updateUser = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, phone, role, profileComplete } = req.body;

        const user = await User.findById(id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        if (phone) {
            const formattedPhone = formatIndianPhone(phone);
            const existingPhone = await User.findOne({ phone: formattedPhone, _id: { $ne: id } });
            if (existingPhone) {
                return res.status(400).json({
                    success: false,
                    message: "Phone number already in use",
                });
            }
            user.phone = formattedPhone;
        }

        if (email !== undefined) {
            if (email === "") {
                user.email = undefined;
            } else {
                const trimmedEmail = email.trim().toLowerCase();
                const existingEmail = await User.findOne({ email: trimmedEmail, _id: { $ne: id } });
                if (existingEmail) {
                    return res.status(400).json({
                        success: false,
                        message: "Email already in use",
                    });
                }
                user.email = trimmedEmail;
            }
        }

        if (name !== undefined) user.name = name;
        if (role !== undefined) user.role = role;

        if (profileComplete !== undefined) {
            user.profileComplete = profileComplete === "true" || profileComplete === true;
        }

        // Handle profile image upload
        if (req.file) {
            user.profileImage = req.file.path.replace(/\\/g, "/");
        } else if (req.files && req.files.length > 0) {
            const file = req.files.find(f => f.fieldname === "profileImage") || req.files[0];
            user.profileImage = file.path.replace(/\\/g, "/");
        }

        await user.save();

        res.status(200).json({
            success: true,
            message: "User updated successfully",
            user,
        });
    } catch (error) {
        console.error("Update User Error:", error);
        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// ========================================
// TOGGLE BLOCK USER
// ========================================
exports.toggleBlockUser = async (req, res) => {
    try {
        const { id } = req.params;

        const user = await User.findById(id);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }

        user.isBlocked = !user.isBlocked;
        await user.save();

        res.status(200).json({
            success: true,
            message: `User ${user.isBlocked ? "blocked" : "unblocked"} successfully`,
            isBlocked: user.isBlocked,
            user,
        });
    } catch (error) {
        console.error("Toggle Block User Error:", error);
        res.status(500).json({
            success: false,
            message: "Server error",
        });
    }
};

// ========================================
// GET LOGIN & ACTIVITY LOGS (MONITORING)
// ========================================
exports.getLoginLogs = async (req, res) => {
    try {
        const limit = Math.min(100, Math.max(10, parseInt(req.query.limit) || 50));
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const skip = (page - 1) * limit;

        let logs = await UserLoginLog.find()
            .sort({ loginAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        const totalCount = await UserLoginLog.countDocuments();

        // Fallback for initial rollout: synthesize from existing User records if logs collection is empty
        if (logs.length === 0) {
            const recentUsers = await User.find()
                .sort({ createdAt: -1 })
                .limit(limit)
                .lean();

            logs = recentUsers.map((u) => {
                const loginAt = u.lastLoginAt || u.createdAt;
                const lastActiveAt = u.lastActiveAt || loginAt;
                const duration = Math.max(
                    0,
                    Math.round((new Date(lastActiveAt).getTime() - new Date(loginAt).getTime()) / 1000)
                );
                return {
                    _id: u._id,
                    userId: u._id,
                    name: u.name || "User",
                    phone: u.phone,
                    email: u.email || "",
                    authProvider: u.authProvider || (u.phone?.startsWith("google_") ? "GOOGLE" : "PHONE"),
                    device: "app",
                    ipAddress: "",
                    userAgent: "",
                    loginAt,
                    lastActiveAt,
                    sessionDurationSec: duration,
                };
            });
        }

        // Calculate time gap in minutes between consecutive logins
        // Since logs are sorted newest-first (descending):
        // logs[i] is newer than logs[i+1]. The gap is (logs[i].loginAt - logs[i+1].loginAt).
        const enrichedLogs = logs.map((log, index) => {
            let gapMinutes = null;
            if (index < logs.length - 1 && logs[index + 1]) {
                const currentMs = new Date(log.loginAt).getTime();
                const nextOlderMs = new Date(logs[index + 1].loginAt).getTime();
                gapMinutes = Math.max(0, Math.round((currentMs - nextOlderMs) / 60000));
            }

            const isOnline = Boolean(
                log.lastActiveAt && (Date.now() - new Date(log.lastActiveAt).getTime() < 5 * 60 * 1000)
            );
            const sessionMinutes = log.sessionDurationSec
                ? Math.round(log.sessionDurationSec / 60)
                : 0;

            return {
                ...log,
                gapMinutes,
                isOnline,
                sessionMinutes,
            };
        });

        const latestLogin = enrichedLogs[0];
        const minutesSinceLastLogin = latestLogin
            ? Math.max(0, Math.round((Date.now() - new Date(latestLogin.loginAt).getTime()) / 60000))
            : null;

        // Count logins today and online users
        const { startOfToday } = getIstDateRanges();
        const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
        const [todayLoginsCount, onlineUsersCount] = await Promise.all([
            UserLoginLog.countDocuments({ loginAt: { $gte: startOfToday } }).catch(() => 0),
            User.countDocuments({
                $or: [
                    { lastActiveAt: { $gte: fiveMinAgo } },
                    { lastLoginAt: { $gte: fiveMinAgo } },
                    { createdAt: { $gte: fiveMinAgo } },
                    { updatedAt: { $gte: fiveMinAgo } },
                ],
            }).catch(() => 0),
        ]);

        // OTP Service Health Alert Calculation:
        // Alert if no login recorded for > 180 mins (3 hrs) during daytime (09:00 - 23:00 IST)
        const nowIST = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
        const istHour = nowIST.getUTCHours();
        const isDaytime = istHour >= 9 && istHour <= 23;
        const isOtpWarning =
            minutesSinceLastLogin !== null && minutesSinceLastLogin > 180 && isDaytime;

        res.status(200).json({
            success: true,
            logs: enrichedLogs,
            pagination: {
                page,
                limit,
                total: totalCount || logs.length,
            },
            meta: {
                latestLoginAt: latestLogin ? latestLogin.loginAt : null,
                minutesSinceLastLogin,
                todayLoginsCount: todayLoginsCount || enrichedLogs.length,
                onlineUsersCount,
                otpHealth: {
                    status: isOtpWarning ? "warning" : "healthy",
                    isDaytime,
                    message: isOtpWarning
                        ? `Alert: No user logins recorded in the last ${Math.floor(minutesSinceLastLogin / 60)}h ${minutesSinceLastLogin % 60}m. Please verify SMS Gateway / OTP balance & service!`
                        : "Healthy: User logins and OTP verifications are actively recording.",
                },
            },
        });
    } catch (error) {
        console.error("Get Login Logs Error:", error);
        res.status(500).json({
            success: false,
            message: "Failed to fetch login logs",
            error: error.message,
        });
    }
};