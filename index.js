// Togetherly Express + MongoDB Backend API
import "dotenv/config";
import express from "express";
import cors from "cors";
import { MongoClient, ObjectId } from "mongodb";
import { createRemoteJWKSet, jwtVerify } from "jose";

const app = express();
const PORT = process.env.PORT || 4000;
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:3000";

// Middleware
app.use(express.json());
app.use(
  cors({
    origin: CLIENT_URL,
    credentials: true,
  })
);

// MongoDB Connection (MongoClient)
const client = new MongoClient(process.env.MONGODB_URI);
let db;

async function connectDB() {
  try {
    await client.connect();
    db = client.db("togetherly");
    console.log("MongoDB connected successfully!");
  } catch (err) {
    console.error("MongoDB connection failed:", err);
  }
}
connectDB();

// Better Auth JWKS verify middleware
const jwks = createRemoteJWKSet(new URL(`${CLIENT_URL}/api/auth/jwks`));

async function verifyAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Please sign in first" });
    }

    const token = authHeader.split(" ")[1];
    const { payload } = await jwtVerify(token, jwks);
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

// Helper: MongoDB _id কে string বানানো
function formatEvent(doc) {
  return {
    ...doc,
    _id: doc._id.toString(),
  };
}

// টেস্ট রাউট
app.get("/", (req, res) => {
  res.json({ message: "Togetherly Express API is running" });
});

// ১. সব ইভেন্ট আনা
app.get("/api/events", async (req, res) => {
  try {
    const events = await db.collection("events").find().toArray();
    res.json(events.map(formatEvent));
  } catch (error) {
    res.status(500).json({ message: "Failed to load events" });
  }
});

// ২. একটা নির্দিষ্ট ইভেন্টের বিস্তারিত আনা
app.get("/api/events/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const event = await db
      .collection("events")
      .findOne({ _id: new ObjectId(id) });

    if (!event) {
      return res.status(404).json({ message: "Event not found" });
    }

    res.json(formatEvent(event));
  } catch (error) {
    res.status(500).json({ message: "Failed to load event details" });
  }
});

// ৩. লগইন করা ইউজারের বানানো ইভেন্টগুলো আনা (Manage Events পেজের জন্য)
app.get("/api/my-events", verifyAuth, async (req, res) => {
  try {
    const userId = req.user.sub;
    const events = await db
      .collection("events")
      .find({ creatorId: userId })
      .toArray();

    res.json(events.map(formatEvent));
  } catch (error) {
    res.status(500).json({ message: "Failed to load your events" });
  }
});

// ৪. নতুন ইভেন্ট তৈরি করা
app.post("/api/events", verifyAuth, async (req, res) => {
  try {
    const { title, description, date, location, capacity, imageUrl, category } =
      req.body;

    if (!title || !description || !date || !location) {
      return res.status(400).json({ message: "Required fields are missing" });
    }

    const newEvent = {
      title,
      description,
      date,
      location,
      capacity: capacity ? Number(capacity) : null,
      imageUrl: imageUrl || null,
      category: category || "Community",
      creatorId: req.user.sub,
      creatorEmail: req.user.email || "",
      createdAt: new Date().toISOString(),
    };

    const result = await db.collection("events").insertOne(newEvent);
    const createdEvent = {
      ...newEvent,
      _id: result.insertedId.toString(),
    };

    res.status(201).json(createdEvent);
  } catch (error) {
    res.status(500).json({ message: "Failed to create event" });
  }
});

// ৫. ইভেন্ট আপডেট করা (শুধু creatorId মিললে)
app.patch("/api/events/:id", verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const existing = await db
      .collection("events")
      .findOne({ _id: new ObjectId(id) });

    if (!existing) {
      return res.status(404).json({ message: "Event not found" });
    }

    if (existing.creatorId !== req.user.sub) {
      return res
        .status(403)
        .json({ message: "You can only edit your own events" });
    }

    const { title, description, date, location, capacity, imageUrl, category } =
      req.body;

    const updatedFields = {
      ...(title !== undefined ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(date !== undefined ? { date } : {}),
      ...(location !== undefined ? { location } : {}),
      ...(capacity !== undefined
        ? { capacity: capacity ? Number(capacity) : null }
        : {}),
      ...(imageUrl !== undefined ? { imageUrl: imageUrl || null } : {}),
      ...(category !== undefined ? { category } : {}),
    };

    await db
      .collection("events")
      .updateOne({ _id: new ObjectId(id) }, { $set: updatedFields });

    const updatedEvent = await db
      .collection("events")
      .findOne({ _id: new ObjectId(id) });

    res.json(formatEvent(updatedEvent));
  } catch (error) {
    res.status(500).json({ message: "Failed to update event" });
  }
});

// ৬. ইভেন্ট ডিলিট করা (শুধু creatorId মিললে)
app.delete("/api/events/:id", verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const existing = await db
      .collection("events")
      .findOne({ _id: new ObjectId(id) });

    if (!existing) {
      return res.status(404).json({ message: "Event not found" });
    }

    if (existing.creatorId !== req.user.sub) {
      return res
        .status(403)
        .json({ message: "You can only delete your own events" });
    }

    await db.collection("events").deleteOne({ _id: new ObjectId(id) });
    await db.collection("eventJoins").deleteMany({ eventId: id });

    res.status(200).json({ message: "Event deleted" });
  } catch (error) {
    res.status(500).json({ message: "Failed to delete event" });
  }
});

// ৭. লগইন করা ইউজারের জয়েন করা ইভেন্টগুলো আনা
app.get("/api/joined-events", verifyAuth, async (req, res) => {
  try {
    const userId = req.user.sub;
    const joins = await db
      .collection("eventJoins")
      .find({ userId })
      .toArray();

    const eventIds = joins
      .map((item) => item.eventId)
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));

    if (eventIds.length === 0) {
      return res.json([]);
    }

    const events = await db
      .collection("events")
      .find({ _id: { $in: eventIds } })
      .toArray();

    res.json(events.map(formatEvent));
  } catch (error) {
    res.status(500).json({ message: "Failed to load joined events" });
  }
});

// ৮. ইভেন্টে জয়েন করা
app.post("/api/events/:id/join", verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.sub;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const event = await db
      .collection("events")
      .findOne({ _id: new ObjectId(id) });

    if (!event) {
      return res.status(404).json({ message: "Event not found" });
    }

    const alreadyJoined = await db
      .collection("eventJoins")
      .findOne({ eventId: id, userId });

    if (alreadyJoined) {
      return res.status(200).json({ message: "Already joined" });
    }

    await db.collection("eventJoins").insertOne({
      eventId: id,
      userId,
      userEmail: req.user.email || "",
      joinedAt: new Date().toISOString(),
    });

    res.status(201).json({ message: "Joined event" });
  } catch (error) {
    res.status(500).json({ message: "Failed to join event" });
  }
});

// ৯. ইভেন্ট থেকে লিভ নেওয়া
app.delete("/api/events/:id/join", verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.sub;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    await db.collection("eventJoins").deleteOne({ eventId: id, userId });
    res.status(200).json({ message: "Left event" });
  } catch (error) {
    res.status(500).json({ message: "Failed to leave event" });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
// End of Togetherly Backend Server
