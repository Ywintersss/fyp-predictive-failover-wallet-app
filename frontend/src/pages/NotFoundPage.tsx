import { Link } from "react-router";
import { buttonClasses } from "../components/actions/Button";

/** SCREENS.md 4.9.1. */
export const NotFoundPage = () => (
  <section className="mx-auto flex max-w-form flex-col items-start gap-md py-xl">
    <h1 className="text-headline-sm text-fg">Page not found.</h1>
    <Link to="/" className={buttonClasses("secondary")}>
      Go to home
    </Link>
  </section>
);
