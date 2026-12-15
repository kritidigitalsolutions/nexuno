const express = require("express");
const router = express.Router();

const {
  getActivePopup,
  recordClick,
  recordView,
  recordActionCompleted,
} = require("../../controllers/appPopup.controller");

// Public routes for user/mobile app (does not require login)
router.get("/active", getActivePopup);
router.post("/:id/click", recordClick);
router.post("/:id/action-completed", recordActionCompleted);
router.post("/:id/view", recordView);

module.exports = router;
