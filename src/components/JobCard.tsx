import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Text } from './Text';
import { Badge, Icon } from './ui';
import { colors, radius, shadow } from './theme';
import { date, dateTime } from '@/lib/format';
import { useLookups } from '@/lib/hooks';
import { ageBand, ageBands, brandModel, isFeedbackCollected, partOrderState, warrantyText } from '@/lib/jobs';
import type { Job } from '@/lib/types';

const OPEN = ['open', 'pending'];

/**
 * One job in a list: job number (and the brand's call ID), customer, complaint and unit, technician and visit time.
 * Unfinished jobs get a coloured edge as they age (Settings → job age), as on the web.
 */
export function JobCard({ job }: { job: Job }) {
  const lookups = useLookups();
  const band = ageBand(job, ageBands(lookups.data?.job_age));
  const product = brandModel(job.customer_product);
  const late = OPEN.includes(job.status) && !!job.scheduled_at && new Date(job.scheduled_at).setHours(23, 59, 59, 999) < Date.now();
  const parts = partOrderState(job);
  const warranty = warrantyText(job.customer_product, date);
  return (
    <Pressable
      onPress={() => router.push(`/job/${job.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => [
        { backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 6, ...shadow },
        band && { borderLeftWidth: 4, borderLeftColor: band.color },
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', color: colors.text }} numberOfLines={1}>
            {job.crm_call_id}
          </Text>
          {!!job.external_call_id && (
            <Text style={{ fontSize: 12, color: colors.muted }} numberOfLines={1}>
              Ext. {job.external_call_id}
            </Text>
          )}
        </View>
        {job.priority === 'high' && <Badge text="high" />}
        <Badge text={job.status} />
      </View>
      <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }} numberOfLines={1}>
        {job.customer?.name}
        {job.customer?.city ? <Text style={{ fontWeight: '400', color: colors.muted }}> · {job.customer.city}</Text> : null}
      </Text>
      {(job.complaint_type?.name || product || job.complaint_details) && (
        <Text style={{ color: colors.muted, fontSize: 13 }} numberOfLines={1}>
          {[job.complaint_type?.name, product].filter(Boolean).join(' · ') || job.complaint_details}
        </Text>
      )}
      {job.status === 'part_pending' && !!job.part_pending_note && (
        <Text style={{ color: colors.red, fontSize: 12 }} numberOfLines={1}>
          Waiting for: {job.part_pending_note}
        </Text>
      )}
      {(parts || warranty || band || job.status === 'completed') && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {parts && <Badge text={parts.label} tone={parts.tone} raw />}
          {job.status === 'completed' &&
            (isFeedbackCollected(job) ? <Badge text="Feedback collected" tone="green" raw /> : <Badge text="Feedback pending" tone="amber" raw />)}
          {warranty && <Badge text={warranty} tone="green" raw />}
          {band && <Badge text={`${job.call_age_days ?? 0} days old`} tone={band.tone} raw />}
        </View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
          <Icon name={job.technician ? 'person-outline' : 'person-add-outline'} size={14} color={job.technician ? colors.muted : colors.amber} />
          <Text style={{ fontSize: 12, color: job.technician ? colors.muted : colors.amber, fontWeight: job.technician ? '400' : '600' }} numberOfLines={1}>
            {job.technician?.name ?? 'Unassigned'}
          </Text>
        </View>
        {job.scheduled_at && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="calendar-outline" size={14} color={late ? colors.red : colors.muted} />
            <Text style={{ fontSize: 12, color: late ? colors.red : colors.muted, fontWeight: late ? '600' : '400' }}>{dateTime(job.scheduled_at)}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}
