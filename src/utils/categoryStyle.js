/**
 * Icon and tint for each category (Aurea style: tinted rounded squares).
 * Colours follow the design's chart palette so lists and charts match.
 */
import {
  ShoppingCart,
  Coffee,
  Zap,
  Repeat,
  Car,
  ShoppingBag,
  HeartPulse,
  Plane,
  Landmark,
  ArrowLeftRight,
  Receipt,
  CircleDollarSign,
  Smartphone,
  Home,
  GraduationCap,
  Banknote
} from 'lucide-react';

const STYLES = {
  'Groceries': { icon: ShoppingCart, tone: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300', color: '#10B981' },
  'Dining & Food': { icon: Coffee, tone: 'bg-amber-500/10 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300', color: '#F59E0B' },
  'Utilities & Bills': { icon: Zap, tone: 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300', color: '#4F46E5' },
  'Mobile & Internet': { icon: Smartphone, tone: 'bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300', color: '#8B5CF6' },
  'Rent & Housing': { icon: Home, tone: 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300', color: '#6366F1' },
  'Subscriptions & Software': { icon: Repeat, tone: 'bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300', color: '#8B5CF6' },
  'Transport & Fuel': { icon: Car, tone: 'bg-sky-500/10 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300', color: '#3B82F6' },
  'Shopping': { icon: ShoppingBag, tone: 'bg-pink-500/10 text-pink-600 dark:bg-pink-500/20 dark:text-pink-300', color: '#EC4899' },
  'Health & Fitness': { icon: HeartPulse, tone: 'bg-rose-500/10 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300', color: '#EF4444' },
  'Education': { icon: GraduationCap, tone: 'bg-cyan-500/10 text-cyan-600 dark:bg-cyan-500/20 dark:text-cyan-300', color: '#06B6D4' },
  'Travel': { icon: Plane, tone: 'bg-cyan-500/10 text-cyan-600 dark:bg-cyan-500/20 dark:text-cyan-300', color: '#06B6D4' },
  'Income & Salary': { icon: Landmark, tone: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300', color: '#10B981' },
  'Transfers & Repayments': { icon: ArrowLeftRight, tone: 'bg-sky-500/10 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300', color: '#3B82F6' },
  'Cash & ATM': { icon: Banknote, tone: 'bg-teal-500/10 text-teal-700 dark:bg-teal-500/20 dark:text-teal-300', color: '#14B8A6' },
  'Fees & Banking': { icon: Receipt, tone: 'bg-slate-500/10 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300', color: '#64748B' },
  'General': { icon: CircleDollarSign, tone: 'bg-slate-500/10 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300', color: '#94A3B8' }
};

export function categoryStyle(category) {
  return STYLES[category] || STYLES.General;
}

/** Chart colours in the design's order, for categories without their own. */
export const CHART_COLORS = ['#4F46E5', '#10B981', '#F59E0B', '#EC4899', '#3B82F6', '#EF4444', '#06B6D4', '#8B5CF6', '#64748B'];
