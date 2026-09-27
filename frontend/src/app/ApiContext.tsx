import { createContext, useContext } from "react";
import { api, type ApiClient } from "../lib/api";

/** The one API client (SCREENS.md 1.4.4). Tests provide a client with an absolute base URL. */
export const ApiContext = createContext<ApiClient>(api);

export const useApi = (): ApiClient => useContext(ApiContext);
