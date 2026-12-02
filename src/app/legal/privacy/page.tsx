'use client';

import React from 'react';
import { useFerma } from '@/components/providers/FermaProvider';
import { LegalDocumentShell, type LegalSection } from '@/components/legal/LegalDocumentShell';

const PRIVACY_FR: LegalSection[] = [
  {
    id: 'collecte',
    heading: '1. Données collectées',
    paragraphs: [
      'FermaOne collecte uniquement les données strictement nécessaires au fonctionnement de votre exploitation :',
    ],
    bullets: [
      'Données d’identification : nom complet, e-mail, pseudo employé, téléphone (optionnel), rôle et préférences de langue/thème.',
      'Données opérationnelles d’élevage : sites, bâtiments, espèces, lots d’animaux, pesées, tâches, stocks, soins vétérinaires, photos sanitaires, clients, ventes et dépenses.',
      'Journaux de sécurité : sessions actives, dates de connexion et journal d’audit des opérations sensibles.',
    ],
  },
  {
    id: 'finalites',
    heading: '2. Utilisation des données et engagement zéro revente',
    paragraphs: [
      'Vos données sont traitées exclusivement pour fournir les fonctionnalités de FermaOne (pilotage, alertes, rapports, synchronisation hors-ligne, sécurité).',
      'FermaOne ne vend, ne loue et ne partage jamais vos données d’élevage ou les coordonnées de vos clients à des fins publicitaires ou commerciales tierces.',
    ],
  },
  {
    id: 'securite-isolation',
    heading: '3. Isolation multi-tenant et sécurité technique',
    paragraphs: [
      'FermaOne applique une architecture de sécurité par défense en profondeur adaptée aux organisations multi-sites :',
    ],
    bullets: [
      'Cloisonnement strict par organisation appliqué directement dans PostgreSQL via Row-Level Security (RLS) sur chaque transaction.',
      'Chiffrement TLS en transit, hachage bcrypt des mots de passe, cookies de session HttpOnly et chiffrement AES-256-GCM des clés MFA.',
      'Validation stricte de signature binaire (JPEG, PNG, WebP) et stockage isolé en base PostgreSQL des photos de suivi sanitaire.',
      'Protection anti-CSRF sur l’ensemble des requêtes de modification.',
    ],
  },
  {
    id: 'hebergement',
    heading: '4. Hébergement, sous-traitants et sauvegardes',
    paragraphs: [
      'La plateforme est hébergée sur une infrastructure cloud sécurisée (Netlify pour l’application web et base de données PostgreSQL managée pour la persistance et les sauvegardes). Si l’envoi d’e-mails transactionnels est activé, seuls les e-mails de réinitialisation de mot de passe et d’invitation transitent par le prestataire e-mail configuré (Resend ou Brevo).',
    ],
  },
  {
    id: 'conservation',
    heading: '5. Durée de conservation',
    paragraphs: [
      'Vos données d’exploitation sont conservées tant que votre espace reste actif afin de garantir la continuité de vos historiques zootechniques et comptables. Les jetons temporaires de réinitialisation (1 heure) et d’invitation (72 heures) expirent automatiquement.',
    ],
  },
  {
    id: 'droits',
    heading: '6. Vos droits (accès, export, rectification, suppression)',
    paragraphs: [
      'Conformément aux principes du RGPD et des législations africaines sur la protection des données personnelles (notamment CEDEAO / UEMOA), vous disposez d’un droit d’accès, de rectification, de portabilité (export CSV/Excel/PDF intégré) et de suppression de vos données.',
      'Pour exercer vos droits ou poser une question sur la confidentialité, écrivez à privacy@fermaone.com.',
    ],
  },
];

const PRIVACY_EN: LegalSection[] = [
  {
    id: 'data-collected',
    heading: '1. Data We Collect',
    paragraphs: [
      'FermaOne collects only the information required to run your farm operations:',
    ],
    bullets: [
      'Account details: full name, email address, worker username, optional phone number, role, and language/theme preferences.',
      'Farm operational records: farms, buildings, species, livestock batches, weights, tasks, inventory, veterinary health cases, uploaded photos, customers, sales, and expenses.',
      'Security logs: active sessions, login timestamps, and audit logs for sensitive actions.',
    ],
  },
  {
    id: 'purpose',
    heading: '2. How We Use Data — Zero Ad Resale',
    paragraphs: [
      'Your data is processed solely to deliver FermaOne features (farm monitoring, automated reminders, reports, offline sync, and account security).',
      'FermaOne never sells, rents, or shares your livestock records or customer lists with third-party advertisers or data brokers.',
    ],
  },
  {
    id: 'security-isolation',
    heading: '3. Multi-Tenant Isolation and Security Measures',
    paragraphs: [
      'FermaOne enforces defense-in-depth security controls for multi-site farm organizations:',
    ],
    bullets: [
      'Strict tenant isolation enforced directly inside PostgreSQL via Row-Level Security (RLS) on every transaction.',
      'TLS encryption in transit, bcrypt password hashing, HttpOnly session cookies, and AES-256-GCM encryption for MFA secrets.',
      'Strict binary magic-byte validation (JPEG, PNG, WebP) with tenant-isolated storage inside PostgreSQL for uploaded health photos.',
      'CSRF origin verification across all mutating endpoints.',
    ],
  },
  {
    id: 'hosting',
    heading: '4. Hosting, Sub-Processors, and Backups',
    paragraphs: [
      'FermaOne runs on managed cloud infrastructure (Netlify for application delivery and managed PostgreSQL for durable storage and backups). When transactional email delivery is enabled, only password reset and team invitation emails are transmitted through the configured email provider (Resend or Brevo).',
    ],
  },
  {
    id: 'retention',
    heading: '5. Data Retention',
    paragraphs: [
      'Operational records are retained while your organization remains active to preserve full zootechnical and accounting traceability. Temporary password reset tokens (1 hour) and invitation links (72 hours) expire automatically.',
    ],
  },
  {
    id: 'rights',
    heading: '6. Your Privacy Rights',
    paragraphs: [
      'In line with GDPR and African data protection standards (including ECOWAS / WAEMU frameworks), you have the right to access, rectify, export (built-in CSV/Excel/PDF exports), and request deletion of your personal and organizational data.',
      'To exercise your rights or raise a privacy inquiry, contact privacy@fermaone.com.',
    ],
  },
];

export default function LegalPrivacyPage() {
  const { locale } = useFerma();
  const isFr = locale !== 'en';
  return (
    <LegalDocumentShell
      activeDoc="privacy"
      title={isFr ? 'Politique de Confidentialité' : 'Privacy Policy'}
      subtitle={
        isFr
          ? 'Comment FermaOne protège, cloisonne et sécurise les données de votre exploitation agricole et de vos équipes.'
          : 'How FermaOne protects, isolates, and secures your farm organization and team data.'
      }
      updatedLabel={isFr ? 'Dernière mise à jour : Novembre 2026' : 'Last updated: November 2026'}
      sections={isFr ? PRIVACY_FR : PRIVACY_EN}
    />
  );
}
