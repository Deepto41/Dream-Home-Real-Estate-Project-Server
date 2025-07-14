const express = require('express')
const app = express()
const { MongoClient, ServerApiVersion } = require('mongodb');
const port = process.env.PORT || 3000;
const cors = require("cors");
require("dotenv").config();



app.use(cors());
app.use(express.json());


const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.riqfid6.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;
let usercollection;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});
async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();
  const database = client.db("Home");
    const usercollection = database.collection("user");


    app.post("/users", async (req, res) => {
  try {
    const { email, name, role } = req.body;
    if (!email || !name || !role) {
      return res.status(400).send({ error: "Missing required fields" });
    }

    // Prevent duplicate users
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


    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);


app.get('/', (req, res) => {
  res.send('Home is running')
})

app.listen(port, () => {
  console.log(`Home is running  on port ${port}`)
})