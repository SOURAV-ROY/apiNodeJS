const nodemailer = require("nodemailer");

let cachedTransporter = null;
let cachedKey = null;

const getTransporter = () => {
  const port = process.env.SMTP_PORT
    ? Number(process.env.SMTP_PORT)
    : undefined;
  const key = JSON.stringify({
    host: process.env.SMTP_HOST,
    port,
    user: process.env.SMTP_EMAIL,
    pass: process.env.SMTP_PASSWORD,
  });

  if (cachedTransporter && cachedKey === key) {
    return cachedTransporter;
  }

  if (cachedTransporter && typeof cachedTransporter.close === "function") {
    cachedTransporter.close();
  }

  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    pool: true,
    maxConnections: 5,
    maxMessages: 100,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: process.env.SMTP_EMAIL,
      pass: process.env.SMTP_PASSWORD,
    },
  });
  cachedKey = key;

  return cachedTransporter;
};

const sendMail = async (options) => {
  const transporter = getTransporter();

  const message = {
    from: `${process.env.FROM_NAME} <${process.env.FROM_EMAIL}>`,
    to: options.email,
    subject: options.subject,
    text: options.message,
  };

  const info = await transporter.sendMail(message);

  if (process.env.NODE_ENV !== "test") {
    console.log("Message sent: %s", info.messageId);
  }
};

module.exports = sendMail;
