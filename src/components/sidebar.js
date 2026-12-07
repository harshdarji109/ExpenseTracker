import { auth } from "../config/firebase.js";
import { logoutUser } from "../services/auth.service.js";
import { getInitials } from "../utils/helpers.js";
import { toast } from "./toast.js";

export function renderSidebar({ profile = {}, user = auth.currentUser } = {}) {
  const container = document.getElementById("sidebar");
  if (!container) return;
  const name = profile?.fullName || user?.displayName || "User";
  const email = profile?.email || user?.email || "";
  const account = container.querySelector(".sidebar-user");
  account.querySelector(".avatar").textContent = getInitials(name);
  account.querySelector("strong").textContent = name;
  account.querySelector(".sidebar-user-text > span").textContent = email;
  account.style.visibility = "";
  const logout = container.querySelector("[data-logout]");
  logout.disabled = false;
  logout.onclick = handleLogout;
}

async function handleLogout() {
  try {
    await logoutUser();
    window.location.replace("login.html");
  } catch (error) {
    toast.error("Could not sign out. Please try again.");
    console.error(error);
  }
}
