const connectMongo = require("connect-mongo");
const MongoStore =
  connectMongo.default || connectMongo.MongoStore || connectMongo;

describe("MongoStore Integration Test", () => {
  let store;
  const mongoUrl =
    process.env.MONGO_URI_TEST || "mongodb://127.0.0.1:27017/bnodeapi_test";

  beforeAll(() => {
    store = MongoStore.create({
      mongoUrl,
      collectionName: "test_sessions",
      ttl: 60,
    });
  });

  afterAll(async () => {
    if (store) {
      await store.clear();
      await store.close();
    }
  });

  it("should save and retrieve session data using MongoStore", async () => {
    const sessionId = "test-session-id-12345";
    const sessionData = {
      cookie: { maxAge: 60000, originalMaxAge: 60000 },
      _csrf: "test_csrf_token_secret_abc",
    };

    await new Promise((resolve, reject) => {
      store.set(sessionId, sessionData, (err) => {
        if (err) return reject(err);
        expect(err).toBeFalsy();

        store.get(sessionId, (getErr, retrieved) => {
          if (getErr) return reject(getErr);
          expect(getErr).toBeFalsy();
          expect(retrieved).toBeDefined();
          expect(retrieved._csrf).toBe("test_csrf_token_secret_abc");

          store.destroy(sessionId, (destroyErr) => {
            if (destroyErr) return reject(destroyErr);
            expect(destroyErr).toBeFalsy();
            resolve();
          });
        });
      });
    });
  });
});
