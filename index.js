const express = require("express");
const app = express();
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const port = process.env.PORT || 3000;
const cors = require("cors");
require("dotenv").config();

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
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();
    const database = client.db("Home");
    const usercollection = database.collection("user");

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
    return res.status(400).send({ error: "Only agents can be marked as fraud" });
  }

  const result = await usercollection.updateOne(
    { _id: new ObjectId(id) },
    { $set: { isFraud: true } }
  );

  // Optionally, remove agent's properties from the collection
  const properties = database.collection("properties");
  await properties.deleteMany({ agentEmail: user.email });

  res.send({ message: "Agent marked as fraud and their properties removed" });
});



app.delete("/users/:id", async (req, res) => {
  const id = req.params.id;
  try {
    const result = await usercollection.deleteOne({ _id: new ObjectId(id) });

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
   

    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );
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
