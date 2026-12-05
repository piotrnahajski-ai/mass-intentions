/*
 * Parish settings — edit this file to change names, fees and contact details.
 * Nothing else needs touching for day-to-day changes.
 */
window.APP_CONFIG = {
  parishName: "The Parish of St Peter and the Winchester Martyrs",
  parishShortName: "St Peter & the Winchester Martyrs",
  dioceseLine: "A Parish of the Diocese of Portsmouth",
  tagline: "Bringing people closer to Jesus Christ in hope and joy",

  // Footer contact details
  address: "St Peter's Church, Jewry Street, Winchester, SO23 8RY",
  officePhone: "01962 852804",
  officeEmail: "office@stpeterswinchester.org.uk",
  mainWebsite: "https://catholicwinchester.org.uk",

  // Mass offering
  recommendedFee: 10,          // £ per Mass (minimum offering)
  intentionsPerMass: 1,        // how many intentions may be booked for one Mass
  minNoticeDays: 1,            // bookings close this many days before the Mass

  // Welcome text shown to parishioners
  welcomeTitle: "Book a Mass for a special intention",
  welcomeText:
    "Welcome! Having a Mass offered for a loved one, living or departed, or for a special intention " +
    "is a beautiful and ancient tradition of the Church. Choose a date on the calendar below to see " +
    "which Masses are available, and we will take care of the rest.",

  /*
   * DEMO MODE
   * true  = payments are simulated and emails are shown on screen / stored in the Email Log.
   *         All data is stored in the visitor's own browser (perfect for a GitHub Pages demo).
   * false = intended for a production build connected to a real database, Stripe and an email service.
   */
  demoMode: true,

  /*
   * Optional: real confirmation emails from a static site using EmailJS (https://www.emailjs.com, free tier).
   * Create a service + template with the variables {{to_email}}, {{subject}}, {{message}}, then fill these in.
   */
  emailjs: { serviceId: "", templateId: "", publicKey: "" },

  // Brand colours (also set in css/styles.css :root)
  colours: { navy: "#1c2d4f", gold: "#b08d57" }
};
