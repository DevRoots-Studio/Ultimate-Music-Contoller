export default {
  name: "error",
  type: "distube",
  execute: (arg1, arg2) => {
    let channel = null;
    let error = arg1;

    // Determine which argument is the channel (if any)
    if (arg1 && typeof arg1.send === "function") {
      channel = arg1;
      error = arg2;
    } else if (arg2 && typeof arg2.send === "function") {
      channel = arg2;
      error = arg1;
    }

    if (channel) {
      try {
        const errorMsg = error?.message || String(error);
        channel
          .send(`⛔ | An error encountered: ${errorMsg.slice(0, 1974)}`)
          .catch((e) => console.error("Failed to send error message:", e));
      } catch (err) {
        console.error("Failed to process error message:", err);
      }
    }
    console.error("DisTube Error:", error);
  },
};
