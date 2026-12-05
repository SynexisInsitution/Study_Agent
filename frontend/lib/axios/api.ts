import axios from "axios";
import { getWorkspace } from "@/lib/workspace";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {

  const token = localStorage.getItem("authToken"); // ✅ correct key

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.headers["X-Workspace"] = getWorkspace(); // personal | institution id

  return config;
});

export default api;