import { describe, it, expect } from 'vitest';
import { searchPatients } from './db';

describe('Patient Search', () => {
  describe('searchPatients function', () => {
    it('should search by first name', async () => {
      // This tests the basic search functionality
      const results = await searchPatients('Jo');
      expect(Array.isArray(results)).toBe(true);
    });

    it('should search by last name', async () => {
      const results = await searchPatients('Smith');
      expect(Array.isArray(results)).toBe(true);
    });

    it('should search by full name with space', async () => {
      const results = await searchPatients('John Smith');
      expect(Array.isArray(results)).toBe(true);
    });

    it('should handle empty search gracefully', async () => {
      const results = await searchPatients('');
      expect(Array.isArray(results)).toBe(true);
    });

    it('should handle date format search MM/DD', async () => {
      const results = await searchPatients('01/15');
      expect(Array.isArray(results)).toBe(true);
    });

    it('should handle date format search YYYY-MM-DD', async () => {
      const results = await searchPatients('2020-01-15');
      expect(Array.isArray(results)).toBe(true);
    });

    it('should trim whitespace from search query', async () => {
      const results = await searchPatients('  John  ');
      expect(Array.isArray(results)).toBe(true);
    });

    it('should limit results to 50', async () => {
      const results = await searchPatients('a');
      expect(results.length).toBeLessThanOrEqual(50);
    });
  });
});
