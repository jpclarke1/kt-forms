#!/usr/bin/env python3
"""Generate TypeScript seed data for visit types from Excel file."""

import pandas as pd

# Read the Excel file
df = pd.read_excel('/home/ubuntu/upload/appointment_types.xlsx')

# Map Excel categories to database enum values
category_map = {
    'Well Visit': 'well_visit',
    'Sick Visit': 'sick_visit',
    'Follow Up': 'follow_up',
    'Shot Visit': 'shot_visit',
    'Telehealth': 'telehealth',
    'Other': 'other',
}

# Generate TypeScript array
print("const defaultTypes: Array<{")
print("  code: string;")
print("  name: string;")
print("  description: string;")
print("  category: 'well_visit' | 'sick_visit' | 'follow_up' | 'shot_visit' | 'telehealth' | 'other' | 'no_forms';")
print("  sortOrder: number;")
print("}> = [")

for idx, row in df.iterrows():
    code = str(row['Code']).replace("'", "\\'").strip()
    name = str(row['Name']).replace("'", "\\'").strip()
    desc = str(row['Description']).replace("'", "\\'").strip()
    category = category_map.get(row['Category'], 'other')
    sort_order = idx + 1
    
    print(f"  {{ code: '{code}', name: '{name}', description: '{desc}', category: '{category}', sortOrder: {sort_order} }},")

print("];")
