import { MongoMemoryServer } from "mongodb-memory-server";

let mongod = null;

export async function setup() {
  // Respect an explicitly supplied test database URI (e.g., GitHub Actions mongo service).
  if (process.env.MONGO_URI_TEST) {
    return;
  }

  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri("bnodeapi_test");

  process.env.MONGO_URI_TEST = uri;
  process.env.MONGO_URI = uri;
}

export async function teardown() {
  if (mongod) {
    await mongod.stop();
    mongod = null;
  }
}
