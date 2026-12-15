// IMessaging (required interface, Level 0): the messaging gateway that sends emails / push messages.
// HomeBite has no paid gateway, so this adapter writes the message to the server log.
// Only the Notification Service talks to it (PM1 3.1).
function send(to, subject, text) {
  console.log(`[IMessaging] to ${to}: ${subject} - ${text}`);
  return true;
}
module.exports = { send };
