const express = require("express");
const mongoose = require("mongoose");
const { StatusCodes } = require("http-status-codes");

const router = express.Router();

const DB_STATES = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

router.get("/health", (req, res) => {
  res.status(StatusCodes.OK).json({
    success: true,
    status: "ok",
    db: DB_STATES[mongoose.connection.readyState] || "unknown",
  });
});

router.get("/ready", (req, res) => {
  const readyState = mongoose.connection.readyState;
  const db = DB_STATES[readyState] || "unknown";
  const isReady = readyState === 1;
  res.status(isReady ? StatusCodes.OK : StatusCodes.SERVICE_UNAVAILABLE).json({
    success: isReady,
    status: isReady ? "ready" : "not_ready",
    db,
  });
});

module.exports = router;
