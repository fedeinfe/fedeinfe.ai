// The waiting list of the courses: where it lives in Resend and how much email it may send.

/** Resend segments. The ids are not secret: they do nothing without the API key. */
export const segments = {
  /** People who confirmed their address: the only ones to write to. */
  confirmed: "a8e456cf-cee4-4a6e-8a24-f4f97a02fe2e",
  /** People who filled the form and have not opened the link yet. */
  pending: "3d709100-ebe1-4ef9-adfd-2cb8debc5857",
};

export const limits = {
  /** Requests one address can make in an hour. */
  perVisitorPerHour: 6,
  /** A form sent faster than this was not filled by a person. */
  minFillSeconds: 2,
  /** Resend's free plan sends 100 emails a day. The list stops here and leaves the rest to the booking emails. */
  dailyEmails: 75,
  /** How long the link in the email works. */
  linkDays: 30,
  /** Addresses never confirmed are deleted after this. */
  pendingDays: 60,
};
