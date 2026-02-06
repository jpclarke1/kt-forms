/**
 * Dropbox API Client for uploading completed forms
 * Handles authentication and file uploads to Dropbox
 */

import axios, { AxiosInstance } from 'axios';

interface DropboxConfig {
  accessToken: string;
  appKey: string;
  appSecret: string;
}

interface UploadResult {
  success: boolean;
  path?: string;
  id?: string;
  error?: string;
}

export class DropboxClient {
  private config: DropboxConfig;
  private client: AxiosInstance;
  private contentClient: AxiosInstance;

  constructor(config?: Partial<DropboxConfig>) {
    this.config = {
      accessToken: config?.accessToken || process.env.DROPBOX_ACCESS_TOKEN || '',
      appKey: config?.appKey || process.env.DROPBOX_APP_KEY || '',
      appSecret: config?.appSecret || process.env.DROPBOX_APP_SECRET || '',
    };

    // API client for metadata operations
    this.client = axios.create({
      baseURL: 'https://api.dropboxapi.com/2',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Content client for file uploads
    this.contentClient = axios.create({
      baseURL: 'https://content.dropboxapi.com/2',
      headers: {
        'Content-Type': 'application/octet-stream',
      },
    });
  }

  /**
   * Check if Dropbox is properly configured
   */
  isConfigured(): boolean {
    return !!this.config.accessToken;
  }

  /**
   * Get authorization header
   */
  private getAuthHeader(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.config.accessToken}`,
    };
  }

  /**
   * Sanitize filename for Dropbox (remove invalid characters)
   */
  private sanitizeFilename(filename: string): string {
    // Replace invalid characters with underscores
    return filename.replace(/[<>:"/\\|?*]/g, '_').trim();
  }

  /**
   * Ensure a folder exists in Dropbox (create if it doesn't)
   */
  async ensureFolder(path: string): Promise<boolean> {
    if (!this.isConfigured()) {
      console.log('[Dropbox] Not configured, skipping folder creation');
      return false;
    }

    try {
      await this.client.post(
        '/files/create_folder_v2',
        { path, autorename: false },
        { headers: this.getAuthHeader() }
      );
      console.log(`[Dropbox] Created folder: ${path}`);
      return true;
    } catch (error: any) {
      // Folder might already exist - that's fine
      if (error.response?.data?.error?.['.tag'] === 'path' &&
          error.response?.data?.error?.path?.['.tag'] === 'conflict') {
        return true;
      }
      // Log other errors but don't throw - folder might exist
      console.log(`[Dropbox] Folder check for ${path}:`, error.response?.data?.error_summary || error.message);
      return true;
    }
  }

  /**
   * Upload a file to Dropbox
   * @param filePath The destination path in Dropbox (e.g., /PatientForms/2026/01/12/file.pdf)
   * @param fileData The file contents as a Buffer
   * @returns Upload result with success status and file info
   */
  async uploadFile(filePath: string, fileData: Buffer): Promise<UploadResult> {
    if (!this.isConfigured()) {
      console.log('[Dropbox] Not configured, skipping upload');
      return {
        success: false,
        error: 'Dropbox not configured',
      };
    }

    try {
      // Ensure parent folder exists
      const folderPath = filePath.substring(0, filePath.lastIndexOf('/'));
      await this.ensureFolder(folderPath);

      // Upload the file
      const response = await this.contentClient.post(
        '/files/upload',
        fileData,
        {
          headers: {
            ...this.getAuthHeader(),
            'Content-Type': 'application/octet-stream',
            'Dropbox-API-Arg': JSON.stringify({
              path: filePath,
              mode: 'add',
              autorename: true,
              mute: false,
            }),
          },
        }
      );

      console.log(`[Dropbox] Successfully uploaded: ${response.data.path_display}`);
      return {
        success: true,
        path: response.data.path_display,
        id: response.data.id,
      };
    } catch (error: any) {
      const errorData = error.response?.data;
      const errorMessage = errorData?.error_summary || errorData?.error?.message || error.message;
      console.error(`[Dropbox] Upload failed for ${filePath}:`, errorMessage);
      if (errorData) {
        console.error(`[Dropbox] Full error:`, JSON.stringify(errorData, null, 2));
      }
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Upload a completed form PDF to Dropbox
   * Organizes files by date: /PatientForms/YYYY/MM/DD/PatientName_FormName.pdf
   */
  async uploadCompletedForm(
    pdfData: Buffer,
    patientName: string,
    formName: string,
    completedAt: Date = new Date()
  ): Promise<UploadResult> {
    // Build path: /PatientForms/YYYY/MM/DD/PatientName_FormName.pdf
    const year = completedAt.getFullYear();
    const month = String(completedAt.getMonth() + 1).padStart(2, '0');
    const day = String(completedAt.getDate()).padStart(2, '0');

    const sanitizedPatientName = this.sanitizeFilename(patientName);
    const sanitizedFormName = this.sanitizeFilename(formName);
    const timestamp = completedAt.getTime();

    const filePath = `/PatientForms/${year}/${month}/${day}/${sanitizedPatientName}_${sanitizedFormName}_${timestamp}.pdf`;

    return this.uploadFile(filePath, pdfData);
  }

  /**
   * Test the Dropbox connection
   */
  async testConnection(): Promise<{ success: boolean; accountName?: string; error?: string }> {
    if (!this.isConfigured()) {
      return { success: false, error: 'Dropbox not configured' };
    }

    try {
      const response = await this.client.post(
        '/users/get_current_account',
        null,
        { headers: this.getAuthHeader() }
      );

      return {
        success: true,
        accountName: response.data.name?.display_name || response.data.email,
      };
    } catch (error: any) {
      const errorMessage = error.response?.data?.error_summary || error.message;
      console.error('[Dropbox] Connection test failed:', errorMessage);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }
}

// Export singleton instance
export const dropboxClient = new DropboxClient();
