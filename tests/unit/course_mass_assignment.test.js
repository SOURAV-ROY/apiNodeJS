const { mockCjs } = require("../helpers/cjsMock");
mockCjs(__filename, "../../src/modules/models", () => ({
  Course: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
}));

const { updateCourse } = require("../../src/modules/courses/course.controller");
const { Course } = require("../../src/modules/models");

describe("Course Controller - Mass Assignment Security", () => {
  it("should strip user and bootcamp fields from req.body when updating a course", async () => {
    const mockCourse = {
      _id: "course123",
      user: "user123",
      bootcamp: "bootcamp123",
      title: "Old Course Title",
    };

    Course.findById.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue(mockCourse),
      }),
    });
    Course.findByIdAndUpdate.mockResolvedValue({
      ...mockCourse,
      title: "Updated Course Title",
    });

    const req = {
      params: { id: "course123" },
      user: { id: "user123", role: "publisher" },
      body: {
        title: "Updated Course Title",
        user: "attacker456", // Attempted ownership transfer
        bootcamp: "attackerBootcamp789", // Attempted bootcamp relocation
      },
    };

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const next = vi.fn();

    await new Promise((resolve) => {
      res.json.mockImplementation(() => resolve());
      next.mockImplementation((err) => resolve(err));
      updateCourse(req, res, next);
    });

    expect(Course.findByIdAndUpdate).toHaveBeenCalledWith(
      "course123",
      { title: "Updated Course Title" },
      { returnDocument: "after", runValidators: true },
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
