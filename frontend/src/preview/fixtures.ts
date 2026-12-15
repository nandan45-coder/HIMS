// Isolated visual fixtures. Never merge these with patient records or send them to the API.
export const statusTones = {
  "Checked in": "blue",
  Confirmed: "teal",
  Booked: "purple",
  Completed: "gray",
  Cancelled: "red",
} as const;
export type Visit = {
  name: string;
  doctor: string;
  department: string;
  time: string;
  status: keyof typeof statusTones;
};
export const visits: Visit[] = [
  {
    name: "Priya Sharma",
    doctor: "Dr. Vikram Shah",
    department: "Cardiology",
    time: "09:00",
    status: "Completed",
  },
  {
    name: "Arjun Mehta",
    doctor: "Dr. Neha Gupta",
    department: "General Medicine",
    time: "09:30",
    status: "Checked in",
  },
  {
    name: "Sneha Patel",
    doctor: "Dr. Kavya Rao",
    department: "Dermatology",
    time: "10:00",
    status: "Confirmed",
  },
  {
    name: "Rohan Kapoor",
    doctor: "Dr. Sameer Das",
    department: "Orthopedics",
    time: "10:30",
    status: "Booked",
  },
  {
    name: "Meera Nair",
    doctor: "Dr. Neha Gupta",
    department: "General Medicine",
    time: "11:00",
    status: "Confirmed",
  },
  {
    name: "Aarav Reddy",
    doctor: "Dr. Kavya Rao",
    department: "Dermatology",
    time: "11:30",
    status: "Cancelled",
  },
  {
    name: "Nitya Verma",
    doctor: "Dr. Sara Roy",
    department: "Pediatrics",
    time: "12:00",
    status: "Confirmed",
  },
  {
    name: "Isha Joshi",
    doctor: "Dr. Vikram Shah",
    department: "Cardiology",
    time: "13:30",
    status: "Booked",
  },
  {
    name: "Kabir Das",
    doctor: "Dr. Sameer Das",
    department: "Orthopedics",
    time: "14:00",
    status: "Confirmed",
  },
  {
    name: "Tara Bose",
    doctor: "Dr. Sara Roy",
    department: "Pediatrics",
    time: "14:30",
    status: "Booked",
  },
  {
    name: "Karan Singh",
    doctor: "Dr. Neha Gupta",
    department: "General Medicine",
    time: "15:00",
    status: "Confirmed",
  },
  {
    name: "Anjali Sen",
    doctor: "Dr. Kavya Rao",
    department: "Dermatology",
    time: "16:00",
    status: "Booked",
  },
];
export const wards = [
  { name: "General ward", occupied: 11, available: 4, cleaning: 1 },
  { name: "Private rooms", occupied: 6, available: 3, cleaning: 1 },
  { name: "Intensive care", occupied: 3, available: 3, cleaning: 0 },
];
export const totals = {
  name: "All wards",
  occupied: 0,
  available: 0,
  cleaning: 0,
};
for (const ward of wards) {
  totals.occupied += ward.occupied;
  totals.available += ward.available;
  totals.cleaning += ward.cleaning;
}
export function localDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function formatTime(time: string) {
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}:${time.slice(3)} ${hour < 12 ? "AM" : "PM"}`;
}
