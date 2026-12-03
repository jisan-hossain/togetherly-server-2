# Togetherly Backend

## Tech Stack
- Node.js & Express.js
- MongoDB (Native MongoClient)
- Jose (Better Auth JWT/JWKS verification)

## Local Setup
1. Install dependencies: `npm install`
2. Configure `.env` using `.env.example`
3. Start server: `node index.js`

## API Endpoints
- `GET /` - Health check endpoint
- `GET /api/events` - Fetch all events
- `GET /api/events/:id` - Fetch single event details
- `POST /api/events` - Create a new event (Auth required)
- `PATCH /api/events/:id` - Update an event (Owner only)
- `DELETE /api/events/:id` - Delete an event (Owner only)
- `POST /api/events/:id/join` - Join an event (Auth required)
- `DELETE /api/events/:id/join` - Leave an event (Auth required)
- `GET /api/joined-events` - Fetch joined events for current user

## Environment Variables
- `PORT`: Server port (default: `4000`)
- `MONGODB_URI`: MongoDB Atlas connection string
- `JWT_SECRET`: Secret key for token verification
- `CLIENT_URL`: Allowed frontend origin for CORS
