const pickAllowedFields = (source, allowedFields) => {
  const result = {};
  if (!source || typeof source !== "object") {
    return result;
  }
  for (const field of allowedFields) {
    if (source[field] !== undefined) {
      result[field] = source[field];
    }
  }
  return result;
};

module.exports = pickAllowedFields;
