// Where each role lands after signing in. One place, so a new role only needs adding here.
export function roleHome(role: string): string {
  switch (role) {
    case "Senior officer": return "/senior-dashboard"
    case "Management": return "/management-dashboard"
    case "Administrator": return "/administrator-dashboard"
    default: return "/planning-dashboard"
  }
}
