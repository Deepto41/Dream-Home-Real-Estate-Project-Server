const express = require("express");
const app = express();
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const port = process.env.PORT || 3000;
const cors = require("cors");
require("dotenv").config();
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}
app.use("/uploads", express.static(uploadsDir));
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads/");
  },
  filename: function (req, file, cb) {
    const uniqueName =
      Date.now() +
      "-" +
      Math.round(Math.random() * 1e9) +
      path.extname(file.originalname);
    cb(null, uniqueName);
  },
});
const upload = multer({ storage });

app.use(cors());
app.use(express.json());

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.riqfid6.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});
async function run() {
  try {
    // await client.connect();
    const database = client.db("Home");
    const usercollection = database.collection("user");
    const allproperties = database.collection("properties");
    const offersCollection = database.collection("newOffer");

    //  payment //
    const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

    app.post("/create-payment-intent", async (req, res) => {
      const { amount } = req.body;
      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount,
          currency: "usd",
          payment_method_types: ["card"],
        });
        res.send({ clientSecret: paymentIntent.client_secret });
      } catch (err) {
        console.error(err);
        res.status(500).send({ error: "Failed to create payment intent" });
      }
    });

    app.patch("/offers/:id/pay", async (req, res) => {
      const { id } = req.params;
      const { transactionId } = req.body;

      try {
        const result = await offerCollection.updateOne(
          { _id: new ObjectId(id) },
          {
            $set: {
              status: "bought",
              transactionId,
            },
          }
        );
        res.send(result);
      } catch (err) {
        console.error(err);
        res.status(500).send({ error: "Payment status update failed" });
      }
    });

    app.post("/users", async (req, res) => {
      try {
        const { email, name, role } = req.body;
        if (!email || !name || !role) {
          return res.status(400).send({ error: "Missing required fields" });
        }

        const existingUser = await usercollection.findOne({ email });
        if (existingUser) {
          return res.status(200).send({ message: "User already exists" });
        }

        const result = await usercollection.insertOne({ email, name, role });
        res.status(201).send(result);
      } catch (error) {
        console.error("Error inserting user:", error);
        res.status(500).send({ error: "Internal Server Error" });
      }
    });

    app.get("/users/role/:email", async (req, res) => {
      const email = req.params.email;
      const user = await usercollection.findOne({ email });

      if (!user) return res.status(404).send({ role: null });

      res.send({ role: user.role });
    });

    app.get("/users", async (req, res) => {
      try {
        const users = await usercollection.find().toArray();
        res.send(users);
      } catch (error) {
        console.error("Error fetching users:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    app.patch("/users/role/:id", async (req, res) => {
      try {
        const id = req.params.id;
        const { role } = req.body;

        if (!role || !["admin", "agent", "user"].includes(role)) {
          return res.status(400).send({ error: "Invalid or missing role" });
        }

        const result = await usercollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { role } }
        );

        if (result.modifiedCount > 0) {
          res.send({ message: `User role updated to ${role}` });
        } else {
          res.status(404).send({ message: "User not found" });
        }
      } catch (error) {
        console.error("Error updating role:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    app.patch("/users/fraud/:id", async (req, res) => {
      const id = req.params.id;

      const user = await usercollection.findOne({ _id: new ObjectId(id) });

      if (!user || user.role !== "agent") {
        return res
          .status(400)
          .send({ error: "Only agents can be marked as fraud" });
      }

      const result = await usercollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { isFraud: true } }
      );

      const properties = database.collection("properties");
      await properties.deleteMany({ agentEmail: user.email });

      res.send({
        message: "Agent marked as fraud and their properties removed",
      });
    });

    app.post("/properties", upload.single("image"), async (req, res) => {
      try {
        const { title, location, priceRange, agentName, agentEmail } = req.body;

        const agent = await usercollection.findOne({ email: agentEmail });
        if (!agent || agent.role !== "agent" || agent.isFraud) {
          return res
            .status(403)
            .send({ message: "Unauthorized: Agent is fraud or not allowed" });
        }

        const imageUrl = `${req.protocol}://${req.get("host")}/uploads/${
          req.file.filename
        }`;

        const properties = {
          title,
          location,
          image: imageUrl,
          priceRange,
          agentName,
          agentEmail,
          status: "available",
          createdAt: new Date(),
        };

        const result = await allproperties.insertOne(properties);
        res.status(201).send({ success: true, insertedId: result.insertedId });
      } catch (error) {
        console.error("Error adding property:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    app.delete("/users/:id", async (req, res) => {
      const id = req.params.id;
      try {
        const result = await usercollection.deleteOne({
          _id: new ObjectId(id),
        });

        if (result.deletedCount === 0) {
          return res.status(404).send({ message: "User not found" });
        }

        res.send({ message: "User deleted from database" });
      } catch (error) {
        res.status(500).send({ message: "Error deleting user", error });
      }
    });

    app.get("/users/:email", async (req, res) => {
      const user = await usercollection.findOne({ email: req.params.email });
      if (!user) return res.status(404).send({ error: "User not found" });
      res.send(user);
    });

    app.get("/properties/agent/:email", async (req, res) => {
      const email = req.params.email;
      try {
        const properties = await allproperties
          .find({ agentEmail: email })
          .toArray();
        res.send(properties);
      } catch (error) {
        console.error("Error fetching agent properties:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    app.put("/properties/:id", upload.single("image"), async (req, res) => {
      try {
        const id = req.params.id;
        const { title, location, priceRange } = req.body;

        const updateData = {
          title,
          location,
          priceRange,
          status: "pending",
          updatedAt: new Date(),
        };

        if (req.file) {
          const imageUrl = `${req.protocol}://${req.get("host")}/uploads/${
            req.file.filename
          }`;
          updateData.image = imageUrl;
        }

        const result = await allproperties.updateOne(
          { _id: new ObjectId(id) },
          { $set: updateData }
        );

        if (result.matchedCount === 0) {
          return res.status(404).send({ error: "Property not found" });
        }

        res.send({ message: "Property updated successfully" });
      } catch (error) {
        console.error("Error updating property:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    app.delete("/properties/:id", async (req, res) => {
      const id = req.params.id;
      try {
        const result = await allproperties.deleteOne({ _id: new ObjectId(id) });
        if (result.deletedCount > 0) {
          res.send({ message: "Property deleted successfully" });
        } else {
          res.status(404).send({ error: "Property not found" });
        }
      } catch (error) {
        console.error("Error deleting property:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    app.get("/properties", async (req, res) => {
      const properties = await allproperties.find().toArray();
      res.send(properties);
    });

    app.patch("/properties/:id/verify", async (req, res) => {
      const id = req.params.id;
      const result = await allproperties.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status: "verified" } }
      );
      res.send(result);
    });

    app.patch("/properties/:id/reject", async (req, res) => {
      const id = req.params.id;
      const result = await allproperties.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status: "rejected" } }
      );
      res.send(result);
    });

    app.get("/properties/verified", async (req, res) => {
      try {
        const properties = await allproperties
          .find({ status: "verified" })
          .toArray();

        if (!properties.length) {
          return res.send([]);
        }

        const agentEmails = [
          ...new Set(properties.map((prop) => prop.agentEmail?.toLowerCase())),
        ];
        const agents = await usercollection
          .find({ email: { $in: agentEmails } })
          .project({ email: 1, name: 1, image: 1 })
          .toArray();
        const agentMap = {};
        agents.forEach((agent) => {
          if (agent.email) {
            agentMap[agent.email.toLowerCase()] = agent;
          }
        });

        const enrichedProperties = properties.map((prop) => {
          const agentEmail = prop.agentEmail?.toLowerCase();
          const agent = agentMap[agentEmail];

          return {
            ...prop,
            agentName: agent?.name || prop.agentName || null,
            agentImage: agent?.image || null,
          };
        });

        res.send(enrichedProperties);
      } catch (error) {
        console.error(
          "Error fetching verified properties with agent image:",
          error
        );
        res.status(500).send({ error: "Internal Server Error" });
      }
    });

    app.get("/properties/:id", async (req, res) => {
      try {
        const id = req.params.id;
        const property = await allproperties.findOne({ _id: new ObjectId(id) });
        if (!property)
          return res.status(404).json({ message: "Property not found" });
        res.json(property);
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: "Error fetching property" });
      }
    });

    const wishlistCollection = database.collection("wishlist");

    app.post("/wishlist", async (req, res) => {
      const data = req.body;
      const result = await wishlistCollection.insertOne(data);
      res.send(result);
    });

    const reviewsCollection = database.collection("reviews");
    app.post("/reviews", async (req, res) => {
      const review = req.body;
      review.createdAt = new Date();
      const result = await reviewsCollection.insertOne(review);
      res.send(result);
    });

    app.get("/reviews/:propertyId", async (req, res) => {
      const propertyId = req.params.propertyId;
      const reviews = await reviewsCollection.find({ propertyId }).toArray();
      res.send(reviews);
    });

    app.get("/reviews/latest", async (req, res) => {
      try {
        const latestReviews = await reviewsCollection
          .find({})
          .sort({ createdAt: -1, _id: -1 }) 
          .limit(3)
          .toArray();

        if (!latestReviews.length) {
          return res.send([]); 
        }

        const userEmails = [...new Set(latestReviews.map((r) => r.userEmail))];

        const propertyIds = latestReviews
          .map((r) => {
            try {
              return r.propertyId ? new ObjectId(r.propertyId) : null;
            } catch {
              return null; 
            }
          })
          .filter(Boolean);

        const usersData = await usercollection
          .find({ email: { $in: userEmails } })
          .project({ userEmail: 1, userName: 1, image: 1 })
          .toArray();

        const propertiesData = await allproperties
          .find({ _id: { $in: propertyIds } })
          .project({ _id: 1, title: 1 })
          .toArray();

        const enrichedReviews = latestReviews.map((review) => {
          const user = usersData.find((u) => u.email === review.userEmail);
          const property = propertiesData.find(
            (p) => p._id.toString() === review.propertyId
          );

          return {
            reviewerName: user?.userName || "Unknown",
            reviewerImage: user?.image || "/default-user.png",
            description: review.comment,
            propertyTitle: property?.title || "Untitled Property",
            createdAt: review.createdAt || review._id.getTimestamp(),
          };
        });

        res.send(enrichedReviews);
      } catch (err) {
        console.error("Failed to fetch latest reviews:", err);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    app.get("/wishlist/:userEmail", async (req, res) => {
      const email = req.params.userEmail;

      try {
        const wishlistItems = await wishlistCollection
          .find({ userEmail: email })
          .toArray();

        const propertyIds = wishlistItems.map(
          (item) => new ObjectId(item.propertyId)
        );

        const properties = await allproperties
          .find({ _id: { $in: propertyIds } })
          .toArray();

        const agentEmails = properties.map((p) => p.agentEmail?.toLowerCase());
        const agents = await usercollection
          .find({ email: { $in: agentEmails } })
          .project({ email: 1, name: 1, image: 1 })
          .toArray();

        const agentMap = {};
        agents.forEach((agent) => {
          agentMap[agent.email.toLowerCase()] = agent;
        });

        const enriched = properties.map((prop) => {
          const agent = agentMap[prop.agentEmail?.toLowerCase()];
          return {
            ...prop,
            agentName: agent?.name || prop.agentName || "N/A",
            agentImage: agent?.image || null,
            wishlistId: wishlistItems.find(
              (w) => w.propertyId === prop._id.toString()
            )?._id,
          };
        });

        res.send(enriched);
      } catch (error) {
        console.error("Error fetching wishlist:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    app.delete("/wishlist/:id", async (req, res) => {
      const id = req.params.id;
      try {
        const result = await wishlistCollection.deleteOne({
          _id: new ObjectId(id),
        });
        if (result.deletedCount > 0) {
          res.send({ message: "Wishlist item removed" });
        } else {
          res.status(404).send({ error: "Wishlist item not found" });
        }
      } catch (error) {
        console.error("Error deleting wishlist item:", error);
        res.status(500).send({ error: "Internal server error" });
      }
    });

    app.post("/offers", async (req, res) => {
      try {
        const offer = req.body;
        console.log("Received offer:", offer);

        const { propertyId, buyerEmail, offerAmount, buyingDate } = offer;

        if (!propertyId || !buyerEmail || !offerAmount || !buyingDate) {
          return res.status(400).json({ message: "Missing required fields" });
        }

        if (
          typeof propertyId !== "string" ||
          typeof buyerEmail !== "string" ||
          typeof offerAmount !== "number" ||
          typeof buyingDate !== "string"
        ) {
          return res.status(400).json({ message: "Invalid data types" });
        }

        const newOffer = {
          propertyId: new ObjectId(propertyId),
          buyerEmail,
          offerAmount,
          buyingDate,
          status: "pending",
          createdAt: new Date(),
        };

        const result = await offersCollection.insertOne(newOffer);
        res
          .status(201)
          .json({ message: "Offer submitted successfully", result });
      } catch (err) {
        console.error("Error submitting offer:", err);
        res.status(500).json({ message: "Internal Server Error" });
      }
    });

    app.get("/my-reviews", async (req, res) => {
      const email = req.query.email;
      if (!email) return res.status(400).send({ message: "Email required" });

      try {
        const reviews = await reviewsCollection
          .find({ userEmail: email })
          .toArray();
        res.send(reviews);
      } catch (err) {
        console.error("Error fetching reviews:", err);
        res.status(500).send({ message: "Internal server error" });
      }
    });

    app.delete("/reviews/:id", async (req, res) => {
      try {
        const reviewId = req.params.id;

        const result = await reviewsCollection.deleteOne({
          _id: new ObjectId(reviewId),
        });

        if (result.deletedCount === 0) {
          return res.status(404).json({ message: "Review not found" });
        }

        res.json({ message: "Review deleted successfully" });
      } catch (err) {
        console.error("Error deleting review:", err);
        res.status(500).json({ message: "Internal Server Error" });
      }
    });

    app.get("/offers", async (req, res) => {
      const email = req.query.email;

      try {
        const offers = await database
          .collection("newOffer")
          .find({ buyerEmail: email })
          .toArray();

        const offersWithProperty = await Promise.all(
          offers.map(async (offer) => {
            const property = await database.collection("properties").findOne({
              _id: new ObjectId(offer.propertyId),
            });
            return { ...offer, property };
          })
        );

        res.send(offersWithProperty);
      } catch (error) {
        console.error("Error fetching offers:", error);
        res.status(500).send({ message: "Failed to fetch offers" });
      }
    });

    app.patch("/offers/:id/payment-success", async (req, res) => {
      const id = req.params.id;
      const { transactionId } = req.body;

      const result = await database.collection("newOffer").updateOne(
        { _id: new ObjectId(id) },
        {
          $set: {
            status: "bought",
            transactionId: transactionId,
          },
        }
      );

      res.send(result);
    });

    app.post("/offers", async (req, res) => {
      const { buyerEmail, buyerRole } = req.body;

      if (buyerRole !== "user") {
        return res.status(403).send({ message: "Only users can make offers" });
      }

      const result = await database.collection("newOffer").insertOne(req.body);
      res.send(result);
    });

    app.get("/reviews", async (req, res) => {
      try {
        const reviews = await database.collection("reviews").find({}).toArray();
        res.send(reviews);
      } catch (err) {
        console.error(err);
        res.status(500).send({ message: "Failed to fetch reviews" });
      }
    });

    // delete//
    app.delete("/reviews/:id", async (req, res) => {
      const id = req.params.id;
      try {
        const result = await db
          .collection("reviews")
          .deleteOne({ _id: new ObjectId(id) });
        if (result.deletedCount === 1) {
          res.send({ message: "Review deleted" });
        } else {
          res.status(404).send({ message: "Review not found" });
        }
      } catch (err) {
        console.error("Delete review failed:", err);
        res.status(500).send({ message: "Internal server error" });
      }
    });

    // await client.db("admin").command({ ping: 1 });
    // console.log(
    //   "Pinged your deployment. You successfully connected to MongoDB!"
    // );
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("Home is running");
});

app.listen(port, () => {
  console.log(`Home is running  on port ${port}`);
});
