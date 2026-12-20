const asyncHandler = (sou) => (req, res, next) => {
  return Promise.resolve(sou(req, res, next)).catch(next);
};
module.exports = asyncHandler;
