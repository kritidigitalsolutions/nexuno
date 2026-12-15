const express = require("express");
const router = express.Router();

const { isAdmin } = require("../../middlewares/admin.middleware");
const upload = require("../../middlewares/upload.middleware");

const {
  sendNotification,
  uploadImage,
  getNotificationStats,
  getNotifications,
  getNotificationById,
  deleteNotification,
  markAsRead,
  getUnreadCount
} = require("../../controllers/admin/notification.controller");

router.use(isAdmin);

router.post("/send", sendNotification);
router.post("/upload-image", upload.single("image"), uploadImage);
router.get("/stats", getNotificationStats);
router.get("/unread-count", getUnreadCount);
router.get("/:id", getNotificationById);
router.get("/", getNotifications);
router.patch("/:id/read", markAsRead);
router.delete("/:id", deleteNotification);

module.exports = router;
