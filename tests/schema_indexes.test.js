const Bootcamp = require("../models/BootcampModel");
const Course = require("../models/CourseModel");
const Review = require("../models/ReviewModel");
const User = require("../models/UserModel");

describe("Mongoose Schema Indexes", () => {
  it("should index Bootcamp user, sort/filter fields, and sparse publisherLock", () => {
    expect(Bootcamp.schema.path("user").options.index).toBe(true);
    expect(Bootcamp.schema.path("publisherLock").options.unique).toBe(true);
    expect(Bootcamp.schema.path("publisherLock").options.sparse).toBe(true);
    const indexes = Bootcamp.schema.indexes().map(([spec]) => spec);
    expect(indexes).toEqual(
      expect.arrayContaining([
        { createdAt: -1 },
        { averageCost: 1 },
        { averageRating: -1 },
        { careers: 1 },
      ]),
    );
  });

  it("should index Course foreign keys and createdAt", () => {
    expect(Course.schema.path("bootcamp").options.index).toBe(true);
    expect(Course.schema.path("user").options.index).toBe(true);
    const indexes = Course.schema.indexes().map(([spec]) => spec);
    expect(indexes).toContainEqual({ createdAt: -1 });
  });

  it("should cover Review bootcamp via compound unique index without redundant single-field index", () => {
    expect(Review.schema.path("bootcamp").options.index).toBeUndefined();
    expect(Review.schema.path("user").options.index).toBe(true);
    const indexes = Review.schema.indexes();
    expect(indexes).toContainEqual([
      { bootcamp: 1, user: 1 },
      expect.objectContaining({ unique: true }),
    ]);
    expect(indexes.map(([spec]) => spec)).toContainEqual({ createdAt: -1 });
  });

  it("should index User createdAt and normalize email", () => {
    expect(User.schema.path("email").options.lowercase).toBe(true);
    expect(User.schema.path("email").options.trim).toBe(true);
    const indexes = User.schema.indexes().map(([spec]) => spec);
    expect(indexes).toContainEqual({ createdAt: -1 });
  });
});
