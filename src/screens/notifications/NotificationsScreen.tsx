import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Image,
  Linking,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Bell, Check, CheckCheck, ExternalLink, Eye, FileText, Megaphone, Receipt, X } from 'lucide-react-native';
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
  const [ackedIds, setAckedIds] = useState<Record<string, boolean>>({});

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
    if (!item.read) void markAsRead(item.id);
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

  const handleAcknowledge = (item: CustomerNotification) => {
    if (!item.read) void markAsRead(item.id);
    setAckedIds((prev) => ({ ...prev, [item.id]: true }));
    void executeCustomerNotificationAction(item.id, 'ACKNOWLEDGE');
  };

  const handleOfferAction = (item: CustomerNotification) => {
    if (!item.read) void markAsRead(item.id);
    void executeCustomerNotificationAction(
      item.id,
      item.actionType === 'OPEN_LINK' ? 'OPEN_LINK' : 'VIEW_DETAILS',
    );
    setSelected(null);
    const rawLink = typeof item.data?.linkUrl === 'string' ? item.data.linkUrl.trim() : '';
    if (rawLink) {
      const normalized = /^https?:\/\//i.test(rawLink) ? rawLink : `https://${rawLink}`;
      Linking.openURL(normalized).catch(() => {});
      return;
    }
    navigation.navigate('MainTabs', { screen: 'HomeTab' });
  };

  const hasConfiguredAction = (item: CustomerNotification, action: string) =>
    item.actionType === action ||
    (Array.isArray(item.actions) &&
      item.actions.some((a) => a.actionType === action || a.id === action));

  const hasTransactionAction = (item: CustomerNotification) =>
    Boolean(
      item.data?.transactionId ||
        hasConfiguredAction(item, 'VIEW_TRANSACTION') ||
        hasConfiguredAction(item, 'VIEW_INVOICE'),
    );

  const hasAcknowledgeAction = (item: CustomerNotification) =>
    hasConfiguredAction(item, 'ACKNOWLEDGE');

  const isAcknowledged = (item: CustomerNotification) =>
    Boolean(ackedIds[item.id] || item.actionStatus === 'ACKNOWLEDGED');

  const hasOfferAction = (item: CustomerNotification) =>
    Boolean(
      hasConfiguredAction(item, 'OPEN_LINK') ||
        item.data?.linkUrl ||
        item.data?.advertisementId ||
        item.type === 'advertisement',
    );

  const hasDetailsAction = (item: CustomerNotification) =>
    hasConfiguredAction(item, 'VIEW_DETAILS');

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
              <Text style={styles.markAllText}></Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        removeClippedSubviews={false}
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
              <View style={styles.fuelIconBadge}>
                <Image
                  source={require('../../../assets/images/logo.png')}
                  style={styles.logoIcon}
                  resizeMode="cover"
                />
              </View>
              <Text style={styles.title} numberOfLines={2}>
                {item.title}
              </Text>
              {!item.read && <View style={styles.dot} />}
            </View>
            <Text style={styles.message}>{item.message}</Text>
            <Text style={styles.time}>{formatTime(item.createdAt)}</Text>
            {(hasTransactionAction(item) ||
              hasDetailsAction(item) ||
              hasAcknowledgeAction(item) ||
              hasOfferAction(item)) && (
              <View style={styles.actionRow}>
                {hasDetailsAction(item) && (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() => {
                      void executeCustomerNotificationAction(item.id, 'VIEW_DETAILS');
                      handleOpenDetails(item);
                    }}
                  >
                    <Eye size={14} color="#052333" />
                    <Text style={styles.actionBtnText}>View Details</Text>
                  </TouchableOpacity>
                )}
                {hasAcknowledgeAction(item) &&
                  (isAcknowledged(item) ? (
                    <View style={styles.ackedBadge}>
                      <Check size={14} color="#0F766E" />
                      <Text style={styles.ackedBadgeText}>Acknowledged</Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.actionBtnPrimary}
                      onPress={() => handleAcknowledge(item)}
                    >
                      <Check size={14} color="#FFFFFF" />
                      <Text style={styles.actionBtnPrimaryText}>Got It</Text>
                    </TouchableOpacity>
                  ))}
                {hasOfferAction(item) && (
                  <TouchableOpacity
                    style={styles.actionBtnPrimary}
                    onPress={() => handleOfferAction(item)}
                  >
                    {item.data?.linkUrl ? (
                      <ExternalLink size={14} color="#FFFFFF" />
                    ) : (
                      <Megaphone size={14} color="#FFFFFF" />
                    )}
                    <Text style={styles.actionBtnPrimaryText}>
                      {hasConfiguredAction(item, 'OPEN_LINK')
                        ? 'Open Link'
                        : item.data?.linkUrl
                          ? 'Open Offer'
                          : 'View Offer'}
                    </Text>
                  </TouchableOpacity>
                )}
                {hasTransactionAction(item) && (
                  <>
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
                  </>
                )}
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
            {selected && hasAcknowledgeAction(selected) && (
              <View style={styles.actionRow}>
                {isAcknowledged(selected) ? (
                  <View style={styles.ackedBadge}>
                    <Check size={14} color="#0F766E" />
                    <Text style={styles.ackedBadgeText}>Acknowledged</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.actionBtnPrimary}
                    onPress={() => handleAcknowledge(selected)}
                  >
                    <Check size={14} color="#FFFFFF" />
                    <Text style={styles.actionBtnPrimaryText}>Got It</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {selected && hasOfferAction(selected) && (
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.actionBtnPrimary}
                  onPress={() => handleOfferAction(selected)}
                >
                  {selected.data?.linkUrl ? (
                    <ExternalLink size={14} color="#FFFFFF" />
                  ) : (
                    <Megaphone size={14} color="#FFFFFF" />
                  )}
                  <Text style={styles.actionBtnPrimaryText}>
                    {selected.actionType === 'OPEN_LINK'
                      ? 'Open Link'
                      : selected.data?.linkUrl
                        ? 'Open Offer'
                        : 'View Offer'}
                  </Text>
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
    backgroundColor: '#F1F5F9',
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
    borderRadius: 14,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  unreadCard: {
    backgroundColor: '#F8FCFF',
    borderColor: '#BAE6FD',
    borderLeftWidth: 3.5,
    borderLeftColor: '#0B96CD',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  fuelIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#09172A',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoIcon: {
    width: '100%',
    height: '100%',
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
  ackedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#CCFBF1',
  },
  ackedBadgeText: {
    color: '#0F766E',
    fontSize: 12,
    fontWeight: '700',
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

