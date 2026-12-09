const express = require("express");
const router = express.Router();
const { isAdmin } = require("../../middlewares/admin.middleware");
const upload = require("../../middlewares/upload.middleware");

const {
  createPopup,
  getAllPopups,
  getPopupById,
  updatePopup,
  togglePopupStatus,
  deletePopup,
  uploadPopupImage,
} = require("../../controllers/admin/appPopup.controller");

router.use(isAdmin);

router.post("/", createPopup);
router.get("/", getAllPopups);
router.post("/upload-image", upload.single("image"), uploadPopupImage);
router.get("/:id", getPopupById);
router.put("/:id", updatePopup);
router.patch("/:id", updatePopup);
router.patch("/:id/toggle", togglePopupStatus);
router.delete("/:id", deletePopup);

module.exports = router;

