import express from "express";
import bcrypt from "bcryptjs";
import { dbState } from "../config/db.js";
import { User } from "../models/User.js";
import { signToken, optionalAuth } from "../middleware/auth.js";

const router = express.Router();
const memoryUsers = new Map();

router.post("/register", async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password || password.length < 6) {
      return res.status(400).json({ error: "Name, valid email, and password (6+ chars) are required." });
    }
    const normalizedEmail = String(email).toLowerCase().trim();
    const passwordHash = await bcrypt.hash(password, 10);

    if (dbState.connected) {
      const exists = await User.findOne({ email: normalizedEmail });
      if (exists) return res.status(409).json({ error: "An account with this email already exists." });
      const user = await User.create({ name: name.trim(), email: normalizedEmail, passwordHash });
      const token = signToken(user);
      return res.status(201).json({
        token,
        user: { id: String(user._id), name: user.name, email: user.email, role: user.role },
      });
    }

    if (memoryUsers.has(normalizedEmail)) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }
    const user = {
      id: `u-${Date.now()}`,
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: "analyst",
    };
    memoryUsers.set(normalizedEmail, user);
    const token = signToken(user);
    return res.status(201).json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    next(err);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    const normalizedEmail = String(email).toLowerCase().trim();

    let user = null;
    if (dbState.connected) {
      user = await User.findOne({ email: normalizedEmail });
    } else {
      user = memoryUsers.get(normalizedEmail);
    }

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: { id: String(user._id || user.id), name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    next(err);
  }
});

router.get("/me", optionalAuth, (req, res) => {
  if (!req.user) return res.json({ user: null });
  return res.json({ user: req.user });
});

export default router;
