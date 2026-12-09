const express = require("express");
const router = express.Router();
const { isAdmin } = require("../../middlewares/admin.middleware");
const {
  getAdminReels,
  getAdminReelById,
  createReel,
  updateReel,
  deleteReel,
  toggleReelStatus,
  toggleAdminReelLike,
} = require("../../controllers/admin/reel.controller");

router.use(isAdmin);

router.get("/", getAdminReels);
router.post("/", createReel);
router.get("/:id", getAdminReelById);
router.put("/:id", updateReel);
router.delete("/:id", deleteReel);
router.patch("/:id/status", toggleReelStatus);
router.post("/:id/like", toggleAdminReelLike);

module.exports = router;
