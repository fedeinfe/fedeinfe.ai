/// <reference types="astro/client" />
declare namespace App {
  interface Locals {
    /** Set by the middleware on the pages of the dashboard, never elsewhere. */
    admin?: import("./school/store").Student;
  }
}
