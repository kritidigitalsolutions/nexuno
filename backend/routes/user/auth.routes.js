const express = require("express");

const router = express.Router();

const {
  sendOTP,
  verifyOtp,
  googleLogin,
  logout,
} = require("../../controllers/auth.controller");
const { isAuth } = require("../../middlewares/auth.middleware");


// ========================================
// SEND OTP
// ========================================
router.post(
  "/send-otp",
  sendOTP
);



// ========================================
// VERIFY OTP
// ========================================
router.post(
  "/verify-otp",
  verifyOtp
);

// ========================================
// GOOGLE LOGIN
// ========================================
router.post(
  "/google-login",
  googleLogin
);


// ========================================
// LOGOUT
// ========================================
router.post(
  "/logout",
  isAuth,
  logout
);

module.exports = router;