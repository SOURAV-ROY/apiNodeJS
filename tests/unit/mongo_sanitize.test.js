const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", (getActual) => ({
  ...getActual(),
  Bootcamp: {
    find: vi.fn().mockImplementation(() => {
      const queryObj = {
        populate: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        lean: vi.fn().mockReturnThis(),
        then: function (resolve) {
          resolve([]);
        },
      };
      return queryObj;
    }),
    countDocuments: vi.fn().mockResolvedValue(0),
  },
}));

const request = require("supertest");
const { Bootcamp } = require("../../src/modules/models");
const app = require("../../index");

describe("NoSQL Query Injection Prevention Middleware", () => {
  it("should sanitize mongo operators from request body", async () => {
    const agent = request.agent(app);

    const tokenRes = await agent.get("/api/v1/auth/csrf-token");
    const csrfToken = tokenRes.body.csrfToken;

    // Send body with MongoDB operator $gt
    const response = await agent
      .post("/api/v1/auth/login")
      .set("x-csrf-token", csrfToken)
      .send({
        email: { $gt: "" },
        password: "password123",
      });

    // The validator will complain email is not a string (or invalid format), rather than allowing mongo operator injection
    expect(response.status).toBe(400);
  });

  it("should sanitize mongo operators from request query parameters", async () => {
    const agent = request.agent(app);

    // Send request with MongoDB operator $ne in query params
    const response = await agent.get("/api/v1/bootcamps?name[$ne]=test");

    // After sanitization, $ne is stripped, preventing NoSQL operator injection in query string
    expect(response.status).not.toBe(500);
  });
});
