import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Bell, CheckCheck, FileText, Receipt, X } from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { useNotificationStore } from '../../store/notificationStore';
import {
  CustomerNotification,
  executeCustomerNotificationAction,
} from '../../services/notificationService';
import { theme } from '../../theme';

const formatTime = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleString();
};

const NotificationsScreen = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const selectedIdParam = route.params?.selectedNotificationId as string | undefined;

  const { notifications, unreadCount, loading, loadNotifications, markAsRead, markAllAsRead } =
    useNotificationStore();
  const [selected, setSelected] = useState<CustomerNotification | null>(null);

  useFocusEffect(
    useCallback(() => {
      void loadNotifications();
    }, [loadNotifications]),
  );

  useEffect(() => {
    if (!selectedIdParam || notifications.length === 0) return;
    const match = notifications.find((n) => n.id === selectedIdParam);
    if (match) {
      setSelected(match);
      if (!match.read) void markAsRead(match.id);
    }
  }, [selectedIdParam, notifications, markAsRead]);

  const handleOpenDetails = (item: CustomerNotification) => {
    if (!item.read) {
      void markAsRead(item.id);
    }
    setSelected(item);
  };

  const handleAction = (item: CustomerNotification, actionId: 'VIEW_TRANSACTION' | 'VIEW_INVOICE') => {
    void executeCustomerNotificationAction(item.id, actionId);
    setSelected(null);
    const txId = item.data?.transactionId;
    if (txId && typeof txId === 'string') {
      navigation.navigate('TransactionDetails', {
        transactionId: txId,
        ...(actionId === 'VIEW_INVOICE' ? { autoDownloadInvoice: true } : {}),
      });
    } else {
      navigation.navigate('MainTabs', { screen: 'HistoryTab' });
    }
  };

  const hasTransactionAction = (item: CustomerNotification) =>
    Boolean(
      item.data?.transactionId ||
        item.actionType === 'VIEW_TRANSACTION' ||
        item.actionType === 'VIEW_INVOICE',
    );

  return (
    <View style={styles.container}>
      <AppHeader
        title="Notifications"
        showBack
        hideNotification
        rightComponent={
          unreadCount > 0 ? (
            <TouchableOpacity onPress={() => void markAllAsRead()} style={styles.markAllBtn}>
              <CheckCheck size={16} color={theme.colors.surface} />
              <Text style={styles.markAllText}>Read all</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        contentContainerStyle={notifications.length === 0 ? styles.emptyContainer : styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void loadNotifications()}
            tintColor={theme.colors.primary}
          />
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.card, !item.read && styles.unreadCard]}
            activeOpacity={0.75}
            onPress={() => handleOpenDetails(item)}
          >
            <View style={styles.row}>
              <Text style={styles.title} numberOfLines={2}>
                {item.title}
              </Text>
              {!item.read && <View style={styles.dot} />}
            </View>
            <Text style={styles.message}>{item.message}</Text>
            <Text style={styles.time}>{formatTime(item.createdAt)}</Text>
            {hasTransactionAction(item) && (
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => handleAction(item, 'VIEW_TRANSACTION')}
                >
                  <Receipt size={14} color="#052333" />
                  <Text style={styles.actionBtnText}>View Transaction</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtnPrimary}
                  onPress={() => handleAction(item, 'VIEW_INVOICE')}
                >
                  <FileText size={14} color="#FFFFFF" />
                  <Text style={styles.actionBtnPrimaryText}>View Invoice</Text>
                </TouchableOpacity>
              </View>
            )}
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Bell size={36} color={theme.colors.textLight} />
            <Text style={styles.emptyTitle}>No notifications yet</Text>
            <Text style={styles.emptySub}>Your fuel alerts and offers will appear here.</Text>
          </View>
        }
      />

      <Modal
        visible={!!selected}
        transparent
        animationType="fade"
        onRequestClose={() => setSelected(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={2}>
                {selected?.title}
              </Text>
              <TouchableOpacity onPress={() => setSelected(null)} hitSlop={8}>
                <X size={20} color="#475569" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalTime}>
              {selected ? formatTime(selected.createdAt) : ''}
            </Text>
            <Text style={styles.modalMessage}>{selected?.message}</Text>
            {selected && hasTransactionAction(selected) && (
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => handleAction(selected, 'VIEW_TRANSACTION')}
                >
                  <Receipt size={14} color="#052333" />
                  <Text style={styles.actionBtnText}>View Transaction</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtnPrimary}
                  onPress={() => handleAction(selected, 'VIEW_INVOICE')}
                >
                  <FileText size={14} color="#FFFFFF" />
                  <Text style={styles.actionBtnPrimaryText}>View Invoice</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F8FA',
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  markAllText: {
    color: theme.colors.surface,
    fontSize: 12,
    fontWeight: '600',
  },
  listContent: {
    padding: 16,
    gap: 10,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E6EEF2',
    marginBottom: 10,
  },
  unreadCard: {
    borderColor: '#0B96CD',
    backgroundColor: '#F0F9FD',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#052333',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0B96CD',
  },
  message: {
    marginTop: 4,
    fontSize: 13,
    color: '#475569',
    lineHeight: 18,
  },
  time: {
    marginTop: 8,
    fontSize: 11,
    color: '#94A3B8',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    flexWrap: 'wrap',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#E6F4FA',
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#052333',
  },
  actionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#052333',
  },
  actionBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  emptyBox: {
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#052333',
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 35, 51, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  modalTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#052333',
  },
  modalTime: {
    marginTop: 4,
    fontSize: 11,
    color: '#94A3B8',
  },
  modalMessage: {
    marginTop: 12,
    fontSize: 14,
    color: '#334155',
    lineHeight: 20,
  },
});

export default NotificationsScreen;

