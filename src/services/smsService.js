import { Capacitor } from '@capacitor/core';
import { request } from './api';

export const isNative = Capacitor.isNativePlatform();

export const smsService = {
  isAvailable: () => isNative && Boolean(Capacitor.Plugins.SmsReader),

  readInbox: async (limit = 100) => {
    if (!smsService.isAvailable()) {
      throw new Error('Native SMS reader is only available when running as an Android APK.');
    }
    const result = await Capacitor.Plugins.SmsReader.readInboxSms({ limit });
    return result.messages || [];
  },

  syncSmsMessages: async (messages) => {
    // Send to backend API for rule-based parsing and persistent storage
    return request('/sms/sync', { method: 'POST', body: JSON.stringify({ messages }) });
  },

  listenForIncoming: (onMessage) => {
    if (!smsService.isAvailable()) return () => {};
    const listener = Capacitor.Plugins.SmsReader.addListener('smsReceived', onMessage);
    return () => {
      listener.remove();
    };
  }
};
