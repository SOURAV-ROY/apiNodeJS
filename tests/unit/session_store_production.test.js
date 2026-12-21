const { mockCjs, resetCjsConsumers } = require("../helpers/cjsMock");

const mockStoreInstance = {
  get: vi.fn(),
  set: vi.fn(),
  destroy: vi.fn(),
  on: vi.fn(),
  close: vi.fn(),
};

const mockCreate = vi.fn().mockReturnValue(mockStoreInstance);

mockCjs(__filename, "connect-mongo", () => ({
  create: mockCreate,
  MongoStore: {
    create: mockCreate,
  },
  default: {
    create: mockCreate,
  },
}));

const fakeClient = { db: vi.fn() };
mockCjs(__filename, "../../src/infrastructure/db", () =>
  vi.fn().mockResolvedValue({
    connection: { getClient: () => fakeClient },
  }),
);

describe("Production Session Store Configuration", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    resetCjsConsumers();
    process.env = { ...originalEnv };
    mockCreate.mockClear();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it("should configure MongoStore in production and NOT emit MemoryStore warning", () => {
    process.env.NODE_ENV = "production";
    process.env.SESSION_SECRET =
      "production_session_secret_32_characters_long!";
    process.env.JWT_SECRET = "production_jwt_secret_32_characters_long!";
    process.env.MONGO_URI = "mongodb://127.0.0.1:27017/bnodeapi_test";

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    // Import app under production env
    require("../../index");

    // Verify MongoStore.create reuses Mongoose client pool via clientPromise
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        clientPromise: expect.any(Promise),
        collectionName: "sessions",
      }),
    );

    // Verify MemoryStore warning was not emitted
    const memoryStoreWarnings = warnSpy.mock.calls.filter((call) =>
      call.some(
        (arg) =>
          typeof arg === "string" &&
          arg.includes(
            "MemoryStore is not\ndesigned for a production environment",
          ),
      ),
    );

    expect(memoryStoreWarnings.length).toBe(0);
    warnSpy.mockRestore();
  });

  it("should enforce MONGO_URI in production mode", () => {
    const dotenv = require("dotenv");
    const configSpy = vi.spyOn(dotenv, "config").mockReturnValue({});

    process.env.NODE_ENV = "production";
    process.env.SESSION_SECRET =
      "production_session_secret_32_characters_long!";
    process.env.JWT_SECRET = "production_jwt_secret_32_characters_long!";
    delete process.env.MONGO_URI;

    try {
      expect(() => {
        require("../../index");
      }).toThrow(/MONGO_URI/);
    } finally {
      configSpy.mockRestore();
    }
  });
});
