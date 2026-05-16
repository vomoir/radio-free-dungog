import { create } from 'zustand';
import { 
  collection, 
  query, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  deleteDoc, 
  doc, 
  updateDoc,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  getDocs,
  setDoc
} from 'firebase/firestore';
import { db } from '../lib/firebase';

export type MessageType = 'general' | 'question' | 'request';

export interface Message {
  id: string;
  text: string;
  userId: string;
  userName: string;
  userPhoto?: string;
  type: MessageType;
  likes?: string[];
  createdAt: any;
}

interface MessageState {
  messages: Message[];
  blockedUsers: string[];
  setMessages: (messages: Message[]) => void;
  sendMessage: (text: string, type: MessageType, user: any) => Promise<void>;
  deleteMessage: (messageId: string) => Promise<void>;
  toggleLike: (messageId: string, userId: string) => Promise<void>;
  blockUser: (userId: string) => Promise<void>;
  fetchBlockedUsers: () => Promise<void>;
  clearAllMessages: () => Promise<void>;
}

const LOCAL_STORAGE_KEY = 'rfd_interaction_log';

export const useMessageStore = create<MessageState>((set, get) => ({
  messages: [],
  blockedUsers: [],

  setMessages: (messages) => {
    set({ messages });
    // Persistence: Log of interactions in localstorage
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(messages));
  },

  sendMessage: async (text, type, user) => {
    if (get().blockedUsers.includes(user.uid)) {
      throw new Error('You are blocked from sending messages.');
    }

    await addDoc(collection(db, 'messages'), {
      text,
      type,
      userId: user.uid,
      userName: user.displayName || user.email || 'Anonymous',
      userPhoto: user.photoURL || '',
      likes: [],
      createdAt: serverTimestamp(),
    });
  },

  deleteMessage: async (messageId) => {
    await deleteDoc(doc(db, 'messages', messageId));
  },

  toggleLike: async (messageId, userId) => {
    const message = get().messages.find(m => m.id === messageId);
    if (!message) return;

    const likes = message.likes || [];
    const isLiked = likes.includes(userId);
    const messageRef = doc(db, 'messages', messageId);

    try {
      await updateDoc(messageRef, {
        likes: isLiked ? arrayRemove(userId) : arrayUnion(userId)
      });
    } catch (error: any) {
      console.error('Failed to toggle like:', error);
      throw error;
    }
  },

  clearAllMessages: async () => {
    const querySnapshot = await getDocs(collection(db, 'messages'));
    const deletePromises = querySnapshot.docs.map((doc) => deleteDoc(doc.ref));
    await Promise.all(deletePromises);
  },

  blockUser: async (userId) => {
    await setDoc(doc(db, 'blocked_users', userId), {
      blockedAt: serverTimestamp(),
    });
    set((state) => ({ blockedUsers: [...state.blockedUsers, userId] }));
  },

  fetchBlockedUsers: async () => {
    const querySnapshot = await getDocs(collection(db, 'blocked_users'));
    const blockedIds = querySnapshot.docs.map((doc) => doc.id);
    set({ blockedUsers: blockedIds });
  },
}));

// Initialize real-time listener for messages
export const initMessageListener = () => {
  const q = query(collection(db, 'messages'), orderBy('createdAt', 'asc'));
  return onSnapshot(q, (snapshot) => {
    const messages = snapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as Message[];
    useMessageStore.getState().setMessages(messages);
  });
};
