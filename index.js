import "dotenv/config";
import express from "express";
import cors from "cors";
import { MongoClient, ObjectId } from "mongodb";
import { createRemoteJWKSet, jwtVerify } from "jose";

const app = express();
const PORT = process.env.PORT || 4000;
const CLIENT_URL = process.env.CLIENT_URL;
const MONGODB_URI = process.env.MONGODB_URI;
const DB_NAME = process.env.DB_NAME || "togetherly";

if (!CLIENT_URL) {
  throw new Error("CLIENT_URL is missing in environment variables");
}

if (!MONGODB_URI) {
  throw new Error("MONGODB_URI is missing in environment variables");
}

app.use(express.json());
app.use(
  cors({
    origin: CLIENT_URL,
    credentials: true,
  })
);

const client = new MongoClient(MONGODB_URI);
let db;

async function connectDB() {
  if (db) return db;
  await client.connect();
  db = client.db(DB_NAME);
  console.log("MongoDB connected successfully!");
  return db;
}

connectDB().catch((err) => {
  console.error("MongoDB connection failed:", err);
});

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

function formatEvent(doc) {
  return {
    ...doc,
    _id: doc._id.toString(),
  };
}

app.get("/", (req, res) => {
  res.json({ message: "Togetherly Express API is running" });
});

app.get("/api/events", async (req, res) => {
  try {
    const database = await connectDB();
    const events = await database.collection("events").find().toArray();
    res.json(events.map(formatEvent));
  } catch (error) {
    res.status(500).json({ message: "Failed to load events" });
  }
});

app.get("/api/events/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const database = await connectDB();
    const event = await database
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

app.get("/api/my-events", verifyAuth, async (req, res) => {
  try {
    const userId = req.user.sub;
    const database = await connectDB();
    const events = await database
      .collection("events")
      .find({ creatorId: userId })
      .toArray();

    res.json(events.map(formatEvent));
  } catch (error) {
    res.status(500).json({ message: "Failed to load your events" });
  }
});

app.post("/api/events", verifyAuth, async (req, res) => {
  try {
    const { title, description, date, location, capacity, imageUrl, category } =
      req.body;

    if (!title || !description || !date || !location) {
      return res.status(400).json({ message: "Required fields are missing" });
    }

    const database = await connectDB();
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

    const result = await database.collection("events").insertOne(newEvent);
    const createdEvent = {
      ...newEvent,
      _id: result.insertedId.toString(),
    };

    res.status(201).json(createdEvent);
  } catch (error) {
    res.status(500).json({ message: "Failed to create event" });
  }
});

app.patch("/api/events/:id", verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const database = await connectDB();
    const existing = await database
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

    await database
      .collection("events")
      .updateOne({ _id: new ObjectId(id) }, { $set: updatedFields });

    const updatedEvent = await database
      .collection("events")
      .findOne({ _id: new ObjectId(id) });

    res.json(formatEvent(updatedEvent));
  } catch (error) {
    res.status(500).json({ message: "Failed to update event" });
  }
});

app.delete("/api/events/:id", verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const database = await connectDB();
    const existing = await database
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

    await database.collection("events").deleteOne({ _id: new ObjectId(id) });
    await database.collection("eventJoins").deleteMany({ eventId: id });

    res.status(200).json({ message: "Event deleted" });
  } catch (error) {
    res.status(500).json({ message: "Failed to delete event" });
  }
});

app.get("/api/joined-events", verifyAuth, async (req, res) => {
  try {
    const userId = req.user.sub;
    const database = await connectDB();
    const joins = await database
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

    const events = await database
      .collection("events")
      .find({ _id: { $in: eventIds } })
      .toArray();

    res.json(events.map(formatEvent));
  } catch (error) {
    res.status(500).json({ message: "Failed to load joined events" });
  }
});

app.post("/api/events/:id/join", verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.sub;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const database = await connectDB();
    const event = await database
      .collection("events")
      .findOne({ _id: new ObjectId(id) });

    if (!event) {
      return res.status(404).json({ message: "Event not found" });
    }

    const alreadyJoined = await database
      .collection("eventJoins")
      .findOne({ eventId: id, userId });

    if (alreadyJoined) {
      return res.status(200).json({ message: "Already joined" });
    }

    await database.collection("eventJoins").insertOne({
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

app.delete("/api/events/:id/join", verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.sub;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const database = await connectDB();
    await database.collection("eventJoins").deleteOne({ eventId: id, userId });
    res.status(200).json({ message: "Left event" });
  } catch (error) {
    res.status(500).json({ message: "Failed to leave event" });
  }
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

export default app;