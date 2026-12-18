import { create } from 'zustand';
import { Customer } from '../types/customer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchWithAuth } from '../services/apiClient';
import { unregisterCustomerDeviceToken } from '../services/notificationService';
import { useNotificationStore } from './notificationStore';

interface AuthState {
  isAuthenticated: boolean;
  user: Customer | null;
  requestOtp: (mobile: string) => Promise<any>;
  login: (mobile: string, otp: string) => Promise<boolean>;
  logout: () => Promise<void>;
  checkSession: () => Promise<void>;
  updateUser: (patch: Partial<Customer>) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  isAuthenticated: false,
  user: null,
  requestOtp: async (mobile) => {
    const response = await fetchWithAuth('/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ mobile }),
    });
    if (response && response.success === false) {
      throw new Error(response.message || response.error || 'Unable to send OTP. Please try again.');
    }
    return response;
  },
  login: async (mobile, otp) => {
    const response = await fetchWithAuth('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ mobile, otp }),
    });
    if (response.success) {
      await AsyncStorage.setItem('userToken', response.data.token);
      set({ isAuthenticated: true, user: response.data.customer });
      return true;
    }
    throw new Error(response.message || response.error || 'Invalid OTP. Please try again.');
  },
  logout: async () => {
    await unregisterCustomerDeviceToken();
    useNotificationStore.getState().reset();
    await AsyncStorage.removeItem('userToken');
    set({ isAuthenticated: false, user: null });
  },
  updateUser: (patch) => {
    set((state) => ({
      user: state.user ? { ...state.user, ...patch } : state.user,
    }));
  },
  checkSession: async () => {
    try {
      const token = await AsyncStorage.getItem('userToken');
      if (token) {
        const data = await fetchWithAuth('/profile');
        if (data.success) {
          console.log('PROFILE_DATA:', JSON.stringify(data));
          set({ isAuthenticated: true, user: data.data?.customer || data.data || data.customer });
          return;
        }
      }
    } catch {
      // Clear bad/expired token silently so normal users go cleanly to login
      await AsyncStorage.removeItem('userToken');
    }
    set({ isAuthenticated: false, user: null });
  },
}));