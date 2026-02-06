import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Calendar } from "lucide-react";
import { formatDateDisplay, formatAge, calculateAge, validateDateOfBirth } from "@shared/dateUtils";

interface DateOfBirthPickerProps {
  value: string;
  onChange: (date: string) => void;
  onValidationChange?: (validation: { valid: boolean; error?: string }) => void;
  onAgeChange?: (age: number) => void;
}

export function DateOfBirthPicker({
  value,
  onChange,
  onValidationChange,
  onAgeChange,
}: DateOfBirthPickerProps) {
  const [validation, setValidation] = useState<{ valid: boolean; error?: string }>({ valid: false });
  const [inputValue, setInputValue] = useState(value ? formatDateDisplay(value) : "");

  const handleDateSelect = (date: Date | undefined) => {
    if (date) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      const newDob = `${year}-${month}-${day}`;
      updateDate(newDob);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target.value;
    setInputValue(input);

    // Try to parse MM/DD/YYYY format
    const mmddyyyyMatch = input.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (mmddyyyyMatch) {
      const month = mmddyyyyMatch[1].padStart(2, "0");
      const day = mmddyyyyMatch[2].padStart(2, "0");
      const year = mmddyyyyMatch[3];
      const newDob = `${year}-${month}-${day}`;
      updateDate(newDob);
    } else if (input === "") {
      // Allow clearing the field
      onChange("");
      setValidation({ valid: false });
      onValidationChange?.({ valid: false });
    }
  };

  const updateDate = (newDob: string) => {
    onChange(newDob);
    const newValidation = validateDateOfBirth(newDob);
    setValidation(newValidation);
    onValidationChange?.(newValidation);

    if (newValidation.valid) {
      const age = calculateAge(newDob);
      onAgeChange?.(age);
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="dob">Date of Birth</Label>
      <div className="flex gap-2">
        <Input
          id="dob"
          type="text"
          placeholder="MM/DD/YYYY"
          value={inputValue}
          onChange={handleInputChange}
          className={`flex-1 ${
            validation.valid ? "" : inputValue && "border-red-500"
          }`}
        />
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className={validation.valid ? "" : "border-red-500"}
            >
              <Calendar className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <CalendarComponent
              mode="single"
              selected={value ? new Date(value) : undefined}
              onSelect={handleDateSelect}
              disabled={(date) => {
                // Disable future dates
                return date > new Date();
              }}
              initialFocus
            />
          </PopoverContent>
        </Popover>
      </div>
      {validation.error && (
        <p className="text-xs text-red-500 mt-1">{validation.error}</p>
      )}
      {validation.valid && value && (
        <p className="text-xs text-green-600 mt-1">Age: {formatAge(value)}</p>
      )}
    </div>
  );
}
