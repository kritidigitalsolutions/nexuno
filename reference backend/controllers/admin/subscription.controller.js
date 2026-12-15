const Subscription = require(
  "../../models/subscription.model"
);

const User = require(
  "../../models/user.model"
);

const Plan = require(
  "../../models/plan.model"
);

const { getIstDateRanges } = require(
  "../../utils/date.helper"
);


// =====================================================
// AUTO EXPIRE OLD SUBSCRIPTIONS
// =====================================================
const expireOldSubscriptions =
  async () => {

    await Subscription.updateMany(
      {
        status: "active",
        endDate: {
          $lt: new Date(),
        },
      },
      {
        $set: {
          status: "expired",
        },
      }
    );
  };


// =====================================================
// 💰 GET TOTAL REVENUE
// =====================================================
exports.getRevenue = async (
  req,
  res
) => {
  try {

    // auto cleanup
    await expireOldSubscriptions();

    const requestedGateways = req.query.gateways || req.query.gateway;
    const match = { amount: { $gt: 0 } };

    if (requestedGateways) {
      const selected = (Array.isArray(requestedGateways) ? requestedGateways.join(",") : String(requestedGateways))
        .split(",")
        .map((g) => g.trim().toLowerCase())
        .filter(Boolean);

      if (selected.length > 0 && !selected.includes("all")) {
        match.paymentGateway = {
          $in: selected.map((g) => new RegExp(`^${g}$`, "i")),
        };
      }
    }

    const result = await Subscription.aggregate([
      { $match: match },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $toDouble: { $ifNull: ["$amount", 0] },
            },
          },
        },
      },
    ]);

    const totalRevenue = result[0]?.total || 0;

    res.status(200).json({
      success: true,
      revenue: totalRevenue,
    });

  } catch (err) {

    console.error(
      "Get Revenue Error:",
      err
    );

    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};


// =====================================================
// 📊 GET SUBSCRIPTION STATS
// =====================================================
exports.getSubscriptionStats =
  async (req, res) => {
    try {

      // auto cleanup
      await expireOldSubscriptions();

      const now = new Date();

      const [
        totalUsers,
        activeSubscriptionUsers,
        activeSubscriptionCount,
        expiredSubscriptionCount,
        cancelledSubscriptionCount,
        totalSubscriptionsCount,
      ] = await Promise.all([
        User.countDocuments(),

        Subscription.distinct(
          "user",
          {
            status: "active",
            endDate: {
              $gte: now,
            },
          }
        ),

        Subscription.countDocuments({
          status: "active",
          endDate: {
            $gte: now,
          },
        }),

        Subscription.countDocuments({
          status: "expired",
        }),

        Subscription.countDocuments({
          status: "cancelled",
        }),

        Subscription.countDocuments(),
      ]);

      const totalSubscribedUsers =
        activeSubscriptionUsers.length;

      const totalNotSubscribedUsers =
        Math.max(
          totalUsers -
            totalSubscribedUsers,
          0
        );

      res.status(200).json({
        success: true,

        data: {
          totalSubscribedUsers,
          totalNotSubscribedUsers,
          activeSubscriptionCount,
          expirySubscriptionCount: expiredSubscriptionCount,
          cancelledSubscriptionCount,
          totalSubscriptionsCount,
        },
      });

    } catch (err) {

      console.error(
        "Subscription Stats Error:",
        err
      );

      res.status(500).json({
        success: false,
        message: err.message,
      });
    }
  };


// =====================================================
// 💵 GET INCOME STATS (WITH MULTI-GATEWAY FILTERING & BREAKDOWNS)
// =====================================================
exports.getIncomeStats =
  async (req, res) => {
    try {

      // auto cleanup
      await expireOldSubscriptions();

      // Compute exact date boundaries aligned with Indian Standard Time (IST, UTC+05:30)
      const {
        startOfYesterday,
        startOfToday,
        startOfTomorrow,
        startOfWeek,
        startOfMonth,
        startOfYear,
      } = getIstDateRanges();

      // Parse requested gateways if specified
      const requestedGateways = req.query.gateways || req.query.gateway;
      let selectedGateways = [];
      if (requestedGateways) {
        selectedGateways = (Array.isArray(requestedGateways) ? requestedGateways.join(",") : String(requestedGateways))
          .split(",")
          .map((g) => g.trim().toLowerCase())
          .filter(Boolean);
      }

      const hasGatewayFilter = selectedGateways.length > 0 && !selectedGateways.includes("all");

      const baseMatch = {
        amount: { $gt: 0 },
      };

      if (hasGatewayFilter) {
        baseMatch.paymentGateway = {
          $in: selectedGateways.map((g) => new RegExp(`^${g}$`, "i")),
        };
      }

      const sumAmount = async (match) => {
        const result = await Subscription.aggregate([
          { $match: match },
          {
            $group: {
              _id: null,
              total: {
                $sum: {
                  $toDouble: { $ifNull: ["$amount", 0] },
                },
              },
            },
          },
        ]);
        return result[0]?.total || 0;
      };

      const sumAmountByGateway = async (dateMatch = {}) => {
        const match = {
          amount: { $gt: 0 },
          ...dateMatch,
        };

        const result = await Subscription.aggregate([
          { $match: match },
          {
            $group: {
              _id: { $toLower: { $ifNull: ["$paymentGateway", "other"] } },
              total: {
                $sum: {
                  $toDouble: { $ifNull: ["$amount", 0] },
                },
              },
              count: { $sum: 1 },
            },
          },
        ]);

        const breakdown = {
          razorpay: 0,
          zaakpay: 0,
          hdfc: 0,
          sabpaisa: 0,
          manual: 0,
          voucher: 0,
          other: 0,
          total: 0,
          counts: {
            razorpay: 0,
            zaakpay: 0,
            hdfc: 0,
            sabpaisa: 0,
            manual: 0,
            voucher: 0,
            other: 0,
            total: 0,
          },
        };

        result.forEach((r) => {
          const gw = r._id || "other";
          const amt = Number(r.total || 0);
          const cnt = Number(r.count || 0);

          if (breakdown[gw] !== undefined) {
            breakdown[gw] += amt;
          } else {
            breakdown[gw] = amt;
          }
          breakdown.total += amt;

          if (breakdown.counts[gw] !== undefined) {
            breakdown.counts[gw] += cnt;
          } else {
            breakdown.counts[gw] = cnt;
          }
          breakdown.counts.total += cnt;
        });

        return breakdown;
      };

      const [
        todayIncome,
        yesterdayIncome,
        weeklyIncome,
        monthlyIncome,
        yearlyIncome,
        totalIncome,
        todayBreakdown,
        yesterdayBreakdown,
        weeklyBreakdown,
        monthlyBreakdown,
        yearlyBreakdown,
        totalBreakdown,
      ] = await Promise.all([
        sumAmount({
          ...baseMatch,
          createdAt: {
            $gte: startOfToday,
            $lt: startOfTomorrow,
          },
        }),

        sumAmount({
          ...baseMatch,
          createdAt: {
            $gte: startOfYesterday,
            $lt: startOfToday,
          },
        }),

        sumAmount({
          ...baseMatch,
          createdAt: {
            $gte: startOfWeek,
            $lt: startOfTomorrow,
          },
        }),

        sumAmount({
          ...baseMatch,
          createdAt: {
            $gte: startOfMonth,
            $lt: startOfTomorrow,
          },
        }),

        sumAmount({
          ...baseMatch,
          createdAt: {
            $gte: startOfYear,
            $lt: startOfTomorrow,
          },
        }),

        sumAmount(baseMatch),

        sumAmountByGateway({
          createdAt: {
            $gte: startOfToday,
            $lt: startOfTomorrow,
          },
        }),

        sumAmountByGateway({
          createdAt: {
            $gte: startOfYesterday,
            $lt: startOfToday,
          },
        }),

        sumAmountByGateway({
          createdAt: {
            $gte: startOfWeek,
            $lt: startOfTomorrow,
          },
        }),

        sumAmountByGateway({
          createdAt: {
            $gte: startOfMonth,
            $lt: startOfTomorrow,
          },
        }),

        sumAmountByGateway({
          createdAt: {
            $gte: startOfYear,
            $lt: startOfTomorrow,
          },
        }),

        sumAmountByGateway({}),
      ]);

      const availableGateways = [
        { id: "razorpay", name: "Razorpay" },
        { id: "zaakpay", name: "Zaakpay" },
        { id: "hdfc", name: "HDFC SmartGateway" },
        { id: "sabpaisa", name: "SabPaisa" },
        { id: "manual", name: "Manual / Cash" },
        { id: "voucher", name: "Promo Voucher" },
        { id: "other", name: "Other" },
      ];

      res.status(200).json({
        success: true,
        data: {
          todayIncome,
          yesterdayIncome,
          weeklyIncome,
          monthlyIncome,
          yearlyIncome,
          totalIncome,
          todayBreakdown,
          yesterdayBreakdown,
          weeklyBreakdown,
          monthlyBreakdown,
          yearlyBreakdown,
          totalBreakdown,
          availableGateways,
          selectedGateways: hasGatewayFilter ? selectedGateways : ["all"],
        },
      });

    } catch (err) {

      console.error(
        "Income Stats Error:",
        err
      );

      res.status(500).json({
        success: false,
        message: err.message,
      });
    }
  };


// =====================================================
// 📋 GET ALL SUBSCRIPTIONS
// =====================================================
exports.getAllSubscriptions =
  async (req, res) => {
    try {

      // auto cleanup
      await expireOldSubscriptions();

      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 10;
      const skip = (page - 1) * limit;
      const search = req.query.search || "";
      const status = req.query.status || "";

      let query = {};

      // 1. Status Filter
      if (status && status !== "all") {
        query.status = status;
      }

      // 2. Platform Filter
      const platform = (req.query.platform || "").toLowerCase();
      if (platform === "website") {
        query.platform = "website";
      } else if (platform === "app") {
        query.$or = [
          { platform: "app" },
          { platform: { $exists: false } },
          { platform: null },
        ];
      }

      // 3. Plan Filter
      const planId = req.query.plan;
      if (planId && planId !== "all") {
        query.plan = planId;
      }

      // 4. Payment Gateway Filter
      const gateway = (req.query.gateway || "").toLowerCase();
      if (gateway && gateway !== "all") {
        query.paymentGateway = gateway;
      }

      // 5. Search Filter (by User name, email, or phone)
      if (search) {
        const users = await User.find({
          $or: [
            { name: { $regex: search, $options: "i" } },
            { email: { $regex: search, $options: "i" } },
            { phone: { $regex: search, $options: "i" } },
          ]
        }).select("_id");

        const userIds = users.map((u) => u._id);
        query.user = { $in: userIds };
      }

      const total = await Subscription.countDocuments(query);

      const sortBy = req.query.sortBy || "createdAt";
      const sortOrder = req.query.sortOrder === "asc" ? 1 : -1;

      const subscriptions =
        await Subscription.find(query)
          .populate(
            "user",
            "name email phone profileImage"
          )
          .populate("plan")
          .sort({
            [sortBy]: sortOrder,
          })
          .skip(skip)
          .limit(limit);

      res.status(200).json({
        success: true,
        subscriptions,
        pagination: {
          total,
          page,
          limit,
          pages: Math.ceil(total / limit),
        }
      });

    } catch (error) {

      console.error(
        "Get All Subscriptions Error:",
        error
      );

      res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  };

// =====================================================
// 🗑️ DELETE SUBSCRIPTION
// =====================================================
exports.deleteSubscription = async (req, res) => {
  try {
    const { id } = req.params;

    const subscription = await Subscription.findById(id);
    if (!subscription) {
      return res.status(404).json({
        success: false,
        message: "Subscription not found",
      });
    }

    await Subscription.findByIdAndDelete(id);

    res.status(200).json({
      success: true,
      message: "Subscription deleted successfully",
    });

  } catch (error) {
    console.error("Delete Subscription Error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// 🔁 CANCEL SUBSCRIPTION (ADMIN)
// =====================================================
exports.cancelSubscription = async (req, res) => {
  try {
    const { id } = req.params;

    const subscription = await Subscription.findById(id);
    if (!subscription) {
      return res.status(404).json({
        success: false,
        message: "Subscription not found",
      });
    }

    subscription.status = "cancelled";
    await subscription.save();

    res.status(200).json({
      success: true,
      message: "Subscription cancelled successfully",
      subscription,
    });

  } catch (error) {
    console.error("Cancel Subscription Error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// ➕ CREATE SUBSCRIPTION (ADMIN)
// =====================================================
exports.createSubscription = async (req, res) => {
  try {
    const { user, plan, amount, currency, startDate, endDate, paymentId, subscriptionId } = req.body;

    if (!user || !plan || !startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: "user, plan, startDate, and endDate are required fields",
      });
    }

    const planDoc = await Plan.findById(plan);
    const subPlatform = req.body.platform || planDoc?.platform || "app";

    const subData = {
      user,
      plan,
      platform: subPlatform,
      paymentGateway: req.body.paymentGateway || "manual",
      amount: amount || 0,
      currency: currency || "INR",
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      status: "active",
    };

    if (paymentId && paymentId.trim()) {
      subData.paymentId = paymentId.trim();
    }
    if (subscriptionId && subscriptionId.trim()) {
      subData.subscriptionId = subscriptionId.trim();
    }

    const newSub = await Subscription.create(subData);

    await User.findByIdAndUpdate(user, {
      $push: { subscriptions: newSub._id }
    });

    const populatedSub = await Subscription.findById(newSub._id)
      .populate("user", "name email phone profileImage")
      .populate("plan");

    res.status(201).json({
      success: true,
      message: "Subscription assigned successfully",
      subscription: populatedSub,
    });

  } catch (error) {
    console.error("Create Subscription Error:", error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};