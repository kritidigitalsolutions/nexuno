const {
  admin,
  firebaseInitialized,
} = require("../config/firebase");

/**
 * Sends a real or mock push notification using Firebase Cloud Messaging.
 * @param {Object} params
 * @param {string} params.token - Target FCM token
 * @param {string} params.title - Notification title
 * @param {string} params.body - Notification body content
 * @param {string} [params.imageUrl] - Notification banner/poster image URL
 * @param {Object} [params.data] - Optional metadata (converted to key-value strings)
 */
const sendPushNotification = async ({ token, title, body, imageUrl, data }) => {
  try {
    if (!token) {
      return { success: false, error: "No token provided" };
    }

    if (!firebaseInitialized) {
      console.log("-----------------------------------------");
      console.log("PUSH NOTIFICATION SENT (MOCK/STUB MODE)");
      console.log("To:", token);
      console.log("Title:", title);
      console.log("Body:", body);
      console.log("ImageUrl:", imageUrl);
      console.log("Data:", data);
      console.log("-----------------------------------------");
      return { success: true, messageId: `mock-id-${Date.now()}` };
    }

    // Convert data fields to strings, as FCM data payload requires string values
    const stringifiedData = {};
    if (data) {
      Object.keys(data).forEach((key) => {
        if (data[key] !== undefined && data[key] !== null) {
          stringifiedData[key] = String(data[key]);
        }
      });
    }

    if (imageUrl) {
      stringifiedData.imageUrl = String(imageUrl);
      stringifiedData.image = String(imageUrl);
    }

    const message = {
      token,
      notification: {
        title,
        body,
        ...(imageUrl ? { imageUrl } : {}),
      },
      data: stringifiedData,
      android: {
        priority: "high", // Deliver immediately, wake device screen
        notification: {
          sound: "default",
          clickAction: "FLUTTER_NOTIFICATION_CLICK",
          channelId: "roccoplay_channel", // Must match Flutter's AndroidNotificationDetails channel ID
          ...(imageUrl ? { imageUrl } : {}),
        },
      },
      apns: {
        headers: {
          "apns-priority": "10", // iOS: highest priority
        },
        payload: {
          aps: {
            alert: { title, body },
            sound: "default",
            badge: 1,
            "mutable-content": 1, // Required for iOS rich notifications with images
          },
        },
        ...(imageUrl ? { fcmOptions: { imageUrl } } : {}),
      },
    };

    const response = await admin.messaging().send(message);
    console.log("Successfully sent FCM notification:", response);
    return { success: true, messageId: response };
  } catch (error) {
    console.error("FCM Send Error:", error);
    return { success: false, error: error.message };
  }
};

/**
 * Sends push notification to multiple tokens in high-performance batches using sendEachForMulticast
 * @param {Object} params
 * @param {string[]} params.tokens - Array of target FCM tokens
 * @param {string} params.title - Notification title
 * @param {string} params.body - Notification body content
 * @param {string} [params.imageUrl] - Notification image URL
 * @param {Object} [params.data] - Optional metadata
 */
const sendMulticastPushNotification = async ({ tokens, title, body, imageUrl, data }) => {
  try {
    const validTokens = (tokens || []).filter(
      (t) => typeof t === "string" && t.trim().length > 0
    );

    if (!validTokens.length) {
      return { success: true, total: 0, sent: 0, failed: 0 };
    }

    if (!firebaseInitialized) {
      console.log("-----------------------------------------");
      console.log(`PUSH NOTIFICATION MULTICAST (MOCK MODE): Sending to ${validTokens.length} tokens`);
      console.log("Title:", title);
      console.log("Body:", body);
      console.log("ImageUrl:", imageUrl);
      console.log("Data:", data);
      console.log("-----------------------------------------");
      return { success: true, total: validTokens.length, sent: validTokens.length, failed: 0 };
    }

    const stringifiedData = {};
    if (data) {
      Object.keys(data).forEach((key) => {
        if (data[key] !== undefined && data[key] !== null) {
          stringifiedData[key] = String(data[key]);
        }
      });
    }

    if (imageUrl) {
      stringifiedData.imageUrl = String(imageUrl);
      stringifiedData.image = String(imageUrl);
    }

    let sent = 0;
    let failed = 0;

    // Process in batches of 500 (Firebase max limit per multicast request)
    const BATCH_SIZE = 500;
    for (let i = 0; i < validTokens.length; i += BATCH_SIZE) {
      const batchTokens = validTokens.slice(i, i + BATCH_SIZE);

      const message = {
        tokens: batchTokens,
        notification: {
          title,
          body,
          ...(imageUrl ? { imageUrl } : {}),
        },
        data: stringifiedData,
        android: {
          priority: "high",
          notification: {
            sound: "default",
            clickAction: "FLUTTER_NOTIFICATION_CLICK",
            channelId: "roccoplay_channel",
            ...(imageUrl ? { imageUrl } : {}),
          },
        },
        apns: {
          headers: {
            "apns-priority": "10",
          },
          payload: {
            aps: {
              alert: { title, body },
              sound: "default",
              badge: 1,
              "mutable-content": 1,
            },
          },
          ...(imageUrl ? { fcmOptions: { imageUrl } } : {}),
        },
      };

      try {
        const response = await admin.messaging().sendEachForMulticast(message);
        sent += response.successCount || 0;
        failed += response.failureCount || 0;
      } catch (batchErr) {
        console.error("FCM Multicast Batch Error:", batchErr);
        failed += batchTokens.length;
      }
    }

    return { success: true, total: validTokens.length, sent, failed };
  } catch (error) {
    console.error("sendMulticastPushNotification Error:", error);
    return { success: false, error: error.message, sent: 0, failed: tokens?.length || 0 };
  }
};

module.exports = {
  sendPushNotification,
  sendMulticastPushNotification,
};
