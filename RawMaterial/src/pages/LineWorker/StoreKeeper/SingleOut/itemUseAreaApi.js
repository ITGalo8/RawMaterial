import Api from "../../../../auth/Api";

// Item use area API (see "Item use area API: frontend guide").
// Failures are thrown as an Error with the server's message, which can be shown to the user.
const BASE = "/v2/common/item-use-area";

const request = async (config) => {
  try {
    const { data: body } = await Api(config);
    if (!body?.success) throw new Error(body?.message || "Something went wrong");
    return body.data;
  } catch (err) {
    throw new Error(err?.response?.data?.message || err?.message || "Something went wrong");
  }
};

// Every use area, sorted by name: [{ id, name, ... }]
export const fetchItemUseAreas = async () => {
  const list = await request({ method: "get", url: `${BASE}/show` });
  return Array.isArray(list) ? list : [];
};

export const USE_AREA_ADD_ROLES = ["Admin", "Store"];

// USE_AREA_ADD_ROLES only
export const createItemUseArea = (name) =>
  request({ method: "post", url: `${BASE}/create`, data: { name: name.trim() } });
