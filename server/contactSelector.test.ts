import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as db from './db';

describe('Contact Selector for SMS Form Sending', () => {
  let testPatientId: number;
  let testContactId1: number;
  let testContactId2: number;

  beforeAll(async () => {
    // Create a test patient with multiple contacts
    const patient = await db.createPatient({
      firstName: 'ContactTest',
      lastName: 'MultiContact',
      dateOfBirth: '2015-05-15',
      preferredLanguage: 'en',
      isActive: true,
    });
    testPatientId = patient.id;

    // Create two contacts with phone numbers
    // contact_information table has: id, patientId, contactType, email, phone, relationship, isPrimary
    const contact1 = await db.createContactInfo({
      patientId: testPatientId,
      contactType: 'phone',
      relationship: 'mother',
      phone: '555-111-1111',
      email: 'mother@test.com',
      isPrimary: true,
    });
    testContactId1 = contact1.id;

    const contact2 = await db.createContactInfo({
      patientId: testPatientId,
      contactType: 'phone',
      relationship: 'father',
      phone: '555-222-2222',
      email: 'father@test.com',
      isPrimary: false,
    });
    testContactId2 = contact2.id;
  });

  afterAll(async () => {
    // Clean up test data - delete contacts first, then update patient status
    if (testPatientId) {
      const contacts = await db.getContactsByPatientId(testPatientId);
      for (const contact of contacts) {
        await db.deleteContactInfo(contact.id);
      }
      // Update patient to inactive
      await db.updatePatient(testPatientId, { isActive: false });
    }
  });

  it('should have multiple contacts for test patient', async () => {
    const contacts = await db.getContactsByPatientId(testPatientId);
    expect(contacts.length).toBe(2);
    expect(contacts.some(c => c.isPrimary)).toBe(true);
    expect(contacts.every(c => c.phone)).toBe(true);
  });

  it('should identify primary contact correctly', async () => {
    const contacts = await db.getContactsByPatientId(testPatientId);
    const primaryContact = contacts.find(c => c.isPrimary);
    expect(primaryContact).toBeDefined();
    expect(primaryContact?.relationship).toBe('mother');
    expect(primaryContact?.phone).toBe('555-111-1111');
  });

  it('should have both contacts with phone numbers for SMS selection', async () => {
    const contacts = await db.getContactsByPatientId(testPatientId);
    const phoneContacts = contacts.filter(c => c.phone);
    expect(phoneContacts.length).toBe(2);
    expect(phoneContacts[0].phone).toBeTruthy();
    expect(phoneContacts[1].phone).toBeTruthy();
  });

  it('should be able to select specific contact by ID', async () => {
    const contacts = await db.getContactsByPatientId(testPatientId);
    
    // Select non-primary contact
    const selectedContact = contacts.find(c => c.id === testContactId2);
    expect(selectedContact).toBeDefined();
    expect(selectedContact?.isPrimary).toBe(false);
    expect(selectedContact?.relationship).toBe('father');
  });

  it('should default to primary contact when no selection is made', async () => {
    const contacts = await db.getContactsByPatientId(testPatientId);
    
    // Simulate default selection logic (same as used in forms.send)
    const defaultContact = contacts.find(c => c.isPrimary) || contacts[0];
    expect(defaultContact).toBeDefined();
    expect(defaultContact?.isPrimary).toBe(true);
    expect(defaultContact?.relationship).toBe('mother');
  });

  it('should fall back to first contact if no primary exists', async () => {
    // Create a patient with no primary contact
    const patient = await db.createPatient({
      firstName: 'NoPrimary',
      lastName: 'Test',
      dateOfBirth: '2018-01-01',
      preferredLanguage: 'en',
      isActive: true,
    });

    await db.createContactInfo({
      patientId: patient.id,
      contactType: 'phone',
      relationship: 'guardian',
      phone: '555-333-3333',
      isPrimary: false,
    });

    await db.createContactInfo({
      patientId: patient.id,
      contactType: 'phone',
      relationship: 'other',
      phone: '555-444-4444',
      isPrimary: false,
    });

    const contacts = await db.getContactsByPatientId(patient.id);
    
    // Simulate default selection logic
    const defaultContact = contacts.find(c => c.isPrimary) || contacts[0];
    expect(defaultContact).toBeDefined();
    expect(defaultContact?.isPrimary).toBe(false);
    
    // Clean up
    for (const contact of contacts) {
      await db.deleteContactInfo(contact.id);
    }
    await db.updatePatient(patient.id, { isActive: false });
  });
});
