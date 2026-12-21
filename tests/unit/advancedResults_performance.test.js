const advancedResults = require("../../src/shared/middleware/advancedResults");

describe("advancedResults Performance & Filter Optimization", () => {
  let req, res, next, mockModel;

  beforeEach(() => {
    req = {
      query: { housing: "true", select: "name,description" },
    };
    res = {};
    next = vi.fn();

    const mockQuery = {
      lean: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      populate: vi.fn().mockReturnThis(),
      lean: vi.fn().mockReturnThis(),
      then: vi.fn((resolve) => resolve([{ name: "Test Bootcamp" }])),
    };

    mockModel = {
      find: vi.fn().mockReturnValue(mockQuery),
      countDocuments: vi.fn().mockResolvedValue(1),
    };
  });

  it("should run countDocuments with parsed filter query and execute find query concurrently via Promise.all", async () => {
    const middleware = advancedResults(mockModel, "courses");
    await middleware(req, res, next);

    expect(mockModel.find).toHaveBeenCalledWith({ housing: "true" });
    expect(mockModel.countDocuments).toHaveBeenCalledWith({ housing: "true" });
    expect(res.advancedResults).toBeDefined();
    expect(res.advancedResults.total).toBe(1);
    expect(res.advancedResults.count).toBe(1);
    expect(res.advancedResults.data).toEqual([{ name: "Test Bootcamp" }]);
    expect(next).toHaveBeenCalled();
  });
});
