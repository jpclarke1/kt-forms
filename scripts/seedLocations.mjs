import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import dotenv from "dotenv";

dotenv.config();

const LOCATIONS = [
  { name: "Agoura Hills", address: "5115 Clareton Dr UNIT 150", city: "Agoura Hills", state: "CA", zipCode: "91301" },
  { name: "Arcadia", address: "16 E Huntington Dr", city: "Arcadia", state: "CA", zipCode: "91006" },
  { name: "Beverly Hills", address: "8733 Beverly Blvd # 200", city: "West Hollywood", state: "CA", zipCode: "90048" },
  { name: "Canyon Country", address: "20655 Soledad Canyon Rd Suite 25", city: "Canyon Country", state: "CA", zipCode: "91351" },
  { name: "Culver City", address: "3831 Hughes Ave #602", city: "Culver City", state: "CA", zipCode: "90232" },
  { name: "Downey", address: "8021 4th Street Suite J", city: "Downey", state: "CA", zipCode: "90241" },
  { name: "Glendale", address: "1530 E Chevy Chase Dr Ste 202", city: "Glendale", state: "CA", zipCode: "91206" },
  { name: "Hollywood", address: "5255 Sunset Blvd", city: "Los Angeles", state: "CA", zipCode: "90027" },
  { name: "La Canada", address: "1021 Foothill Blvd", city: "La Canada Flintridge", state: "CA", zipCode: "91011" },
  { name: "La Mirada", address: "12675 La Mirada Blvd #200", city: "La Mirada", state: "CA", zipCode: "90638" },
  { name: "Mission Hills", address: "10200 Sepulveda Blvd #220", city: "Mission Hills", state: "CA", zipCode: "91345" },
  { name: "Northridge", address: "8628 Reseda Blvd", city: "Northridge", state: "CA", zipCode: "91324" },
  { name: "Pasadena", address: "504 S Sierra Madre Blvd", city: "Pasadena", state: "CA", zipCode: "91107" },
  { name: "Pico Rivera", address: "8337 Telegraph Rd #119", city: "Pico Rivera", state: "CA", zipCode: "90660" },
  { name: "San Fernando", address: "777 Truman St. Suite 105", city: "San Fernando", state: "CA", zipCode: "91340" },
  { name: "Santa Monica", address: "2221 Lincoln Blvd #200", city: "Santa Monica", state: "CA", zipCode: "90404" },
  { name: "Tarzana", address: "18372 Clark St #226", city: "Tarzana", state: "CA", zipCode: "91356" },
  { name: "Torrance", address: "3524 Torrance Blvd Suite 101", city: "Torrance", state: "CA", zipCode: "90503" },
  { name: "Valencia", address: "24330 McBean Pkwy", city: "Valencia", state: "CA", zipCode: "91355" },
  { name: "Van Nuys", address: "14426 Gilmore St Suite B", city: "Van Nuys", state: "CA", zipCode: "91401" },
  { name: "West Hills", address: "7345 Medical Center Dr #400", city: "West Hills", state: "CA", zipCode: "91307" },
  { name: "Whittier", address: "13470 Telegraph Rd", city: "Whittier", state: "CA", zipCode: "90605" },
];

async function seedLocations() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL not set");
    process.exit(1);
  }

  const connection = await mysql.createConnection(process.env.DATABASE_URL);
  
  try {
    console.log("Seeding locations...");
    
    for (const location of LOCATIONS) {
      // Check if location already exists
      const [existing] = await connection.execute(
        "SELECT id FROM locations WHERE name = ?",
        [location.name]
      );
      
      if (existing.length === 0) {
        await connection.execute(
          `INSERT INTO locations (name, address, city, state, zipCode, isActive, createdAt, updatedAt) 
           VALUES (?, ?, ?, ?, ?, true, NOW(), NOW())`,
          [location.name, location.address, location.city, location.state, location.zipCode]
        );
        console.log(`  ✓ Added: ${location.name}`);
      } else {
        console.log(`  - Skipped (exists): ${location.name}`);
      }
    }
    
    console.log("\nSeeding complete! 22 locations added.");
  } catch (error) {
    console.error("Error seeding locations:", error);
    process.exit(1);
  } finally {
    await connection.end();
  }
}

seedLocations();
