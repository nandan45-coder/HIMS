import {
  BarChart3,
  BedDouble,
  CalendarDays,
  ClipboardCheck,
  FileOutput,
  LayoutDashboard,
  Settings,
  Stethoscope,
  UserCog,
  Users,
  WalletCards,
  HeartPulse,
  LogIn,
  KeyRound,
  type LucideIcon,
} from "lucide-react";
export type Destination = {
  title: string;
  path: string;
  icon: LucideIcon;
  description: string;
};
export const groups: { title: string; links: Destination[] }[] = [
  {
    title: "Workspace",
    links: [
      {
        title: "Dashboard",
        path: "/dashboard",
        icon: LayoutDashboard,
        description: "Hospital overview",
      },
      {
        title: "Patients",
        path: "/patients",
        icon: Users,
        description:
          "Register patients, search by UHID and review visit history.",
      },
      {
        title: "Appointments",
        path: "/appointments",
        icon: CalendarDays,
        description: "Book outpatient visits and review daily schedules.",
      },
      {
        title: "Doctors",
        path: "/doctors",
        icon: Stethoscope,
        description: "Manage specialties, profiles and doctor availability.",
      },
      {
        title: "Consultations",
        path: "/consultations",
        icon: ClipboardCheck,
        description: "Record visit notes, advice and prescriptions.",
      },
    ],
  },
  {
    title: "Operations",
    links: [
      {
        title: "Admissions & Beds",
        path: "/admissions",
        icon: BedDouble,
        description: "Manage admissions, ward capacity and bed assignments.",
      },
      {
        title: "Billing & Payments",
        path: "/billing",
        icon: WalletCards,
        description: "Create itemized invoices and verify UPI payments.",
      },
      {
        title: "Discharges",
        path: "/discharges",
        icon: FileOutput,
        description:
          "Review outstanding balances, finalize discharge and release beds.",
      },
      {
        title: "Reports",
        path: "/reports",
        icon: BarChart3,
        description: "Review hospital activity and filter reports by date.",
      },
    ],
  },
  {
    title: "Administration",
    links: [
      {
        title: "Users",
        path: "/users",
        icon: UserCog,
        description: "Manage accounts and staff permissions.",
      },
      {
        title: "Hospital Settings",
        path: "/settings",
        icon: Settings,
        description:
          "Manage hospital details, billing preferences and discharge rules.",
      },
    ],
  },
];
export const modules = groups.flatMap((group) => group.links);
export const destinations = [
  ...modules,
  {
    title: "System status",
    path: "/status",
    icon: HeartPulse,
    description: "Check the database and API.",
  },
  {
    title: "Change password",
    path: "/change-password",
    icon: KeyRound,
    description: "Update your staff password.",
  },
  {
    title: "Staff login",
    path: "/login",
    icon: LogIn,
    description: "Sign in to the staff workspace.",
  },
];
