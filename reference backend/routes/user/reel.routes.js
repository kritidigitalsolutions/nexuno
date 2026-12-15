const express = require("express");
const router = express.Router();
const {
  getReelsFeed,
  trackReelView,
  toggleLikeReel,
  trackReelShare,
  getSingleReel,
} = require("../../controllers/user/reel.controller");

router.get("/", getReelsFeed);
router.get("/:id", getSingleReel);
router.post("/:id/view", trackReelView);
router.post("/:id/like", toggleLikeReel);
router.post("/:id/share", trackReelShare);

module.exports = router;
