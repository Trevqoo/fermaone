'use client';

import React from 'react';
import { useFerma } from '@/components/providers/FermaProvider';
import { LegalDocumentShell, type LegalSection } from '@/components/legal/LegalDocumentShell';

const TERMS_FR: LegalSection[] = [
  {
    id: 'objet',
    heading: '1. Objet du service FermaOne',
    paragraphs: [
      'FermaOne est une plateforme logicielle SaaS dédiée à la gestion multi-espèces des exploitations d’élevage : suivi des lots d’animaux, bâtiments, tâches terrain, stocks d’aliments et médicaments, soins sanitaires, ventes, dépenses et indicateurs financiers.',
      'En créant un compte ou en utilisant FermaOne, vous acceptez les présentes Conditions Générales d’Utilisation au nom de votre exploitation ou organisation agricole.',
    ],
  },
  {
    id: 'comptes',
    heading: '2. Comptes, rôles et sécurité d’accès',
    paragraphs: [
      'Le propriétaire de l’exploitation est responsable de l’administration de son espace, de la création des comptes employés (par e-mail ou par pseudo terrain), de l’attribution des rôles et périmètres par ferme ou par espèce, ainsi que de la révocation des accès en cas de départ d’un collaborateur.',
    ],
    bullets: [
      'Les identifiants et mots de passe sont strictement personnels et doivent rester confidentiels.',
      'L’activation de la double authentification (MFA/TOTP) est recommandée pour tous les comptes propriétaires et responsables financiers.',
      'Toute action sensible est enregistrée dans le journal d’audit de votre organisation.',
    ],
  },
  {
    id: 'avertissement-veterinaire',
    heading: '3. Avertissement zootechnique et vétérinaire',
    paragraphs: [
      'Les rappels de vaccination, guides de phases de croissance, repères de rations alimentaires, calculs de GMQ/IC et alertes de symptômes fournis par FermaOne constituent exclusivement des outils d’aide à la décision opérationnelle.',
      'FermaOne ne remplace en aucun cas l’examen clinique, le diagnostic, la prescription ni le suivi d’un vétérinaire ou d’un technicien zootechnique agréé. Toute décision sanitaire, médicamenteuse ou de délai d’attente avant commercialisation relève de la responsabilité exclusive de l’éleveur et de son vétérinaire.',
    ],
  },
  {
    id: 'propriete-donnees',
    heading: '4. Propriété et portabilité de vos données',
    paragraphs: [
      'Votre organisation conserve à tout moment l’entière propriété intellectuelle et matérielle de toutes les données saisies dans FermaOne (lots, pesées, dossiers sanitaires, photos, stocks, clients, ventes et dépenses).',
      'Vous pouvez exporter vos registres et rapports à tout moment aux formats CSV, Excel ou PDF depuis l’application.',
    ],
  },
  {
    id: 'hors-ligne',
    heading: '5. Disponibilité, mode hors-ligne et synchronisation',
    paragraphs: [
      'FermaOne intègre un mode hors-ligne conçu pour les zones rurales à connectivité intermittente. Les saisies terrain effectuées sans réseau sont mises en file d’attente sur l’appareil et synchronisées automatiquement dès le retour de la connexion.',
      'Il appartient aux utilisateurs de vérifier la confirmation de synchronisation avant de vider le cache navigateur ou de changer d’appareil.',
    ],
  },
  {
    id: 'abonnements',
    heading: '6. Offres, période d’essai et résiliation',
    paragraphs: [
      'Certains plans peuvent inclure une période d’essai gratuite et des limites de fermes ou d’utilisateurs indiquées dans votre espace Paramètres / Abonnement. Vous pouvez demander la résiliation ou l’export complet de votre espace à tout moment.',
    ],
  },
  {
    id: 'contact',
    heading: '7. Support et contact',
    paragraphs: [
      'Pour toute question relative aux présentes conditions ou à l’utilisation de FermaOne, contactez l’équipe support à l’adresse support@fermaone.com.',
    ],
  },
];

const TERMS_EN: LegalSection[] = [
  {
    id: 'scope',
    heading: '1. Purpose of the FermaOne Service',
    paragraphs: [
      'FermaOne is a multi-species livestock and farm operations SaaS platform covering animal batches, buildings, field tasks, feed and veterinary inventory, health cases, sales, expenses, and profitability analytics.',
      'By creating an account or using FermaOne, you accept these Terms of Service on behalf of your farm or agricultural organization.',
    ],
  },
  {
    id: 'accounts',
    heading: '2. Accounts, Roles, and Access Security',
    paragraphs: [
      'The farm owner is responsible for administering their workspace, creating worker accounts (by email or field username), configuring role and species/farm scopes, and revoking access when a team member leaves.',
    ],
    bullets: [
      'Credentials and passwords are personal and must be kept confidential.',
      'Enabling Multi-Factor Authentication (MFA/TOTP) is recommended for all owner and finance accounts.',
      'Sensitive operations are recorded in your organization audit log.',
    ],
  },
  {
    id: 'veterinary-disclaimer',
    heading: '3. Zootechnical and Veterinary Disclaimer',
    paragraphs: [
      'Vaccination reminders, growth phase guides, feed ration estimates, ADG/FCR calculations, and symptom alerts provided by FermaOne are operational decision-support tools only.',
      'FermaOne never replaces clinical examination, diagnosis, prescription, or oversight by a licensed veterinarian. All treatment decisions and withdrawal periods remain the sole responsibility of the farm operator and their veterinarian.',
    ],
  },
  {
    id: 'data-ownership',
    heading: '4. Data Ownership and Portability',
    paragraphs: [
      'Your organization retains full ownership of all records entered into FermaOne (livestock batches, weights, health cases, photos, inventory, customers, sales, and expenses).',
      'You may export your registers and reports at any time in CSV, Excel, or PDF formats directly from the application.',
    ],
  },
  {
    id: 'offline-sync',
    heading: '5. Availability, Offline Mode, and Synchronization',
    paragraphs: [
      'FermaOne provides offline-first field logging for rural environments with intermittent connectivity. Actions recorded offline are queued locally on the device and synchronized automatically once connectivity returns.',
      'Users should verify sync confirmation before clearing browser storage or switching devices.',
    ],
  },
  {
    id: 'subscriptions',
    heading: '6. Plans, Free Trials, and Termination',
    paragraphs: [
      'Plans may include a free trial period and farm/user quotas displayed inside Settings / Subscription. You may request cancellation or full export of your workspace data at any time.',
    ],
  },
  {
    id: 'contact',
    heading: '7. Support and Contact',
    paragraphs: [
      'For questions regarding these terms or your FermaOne workspace, contact our support team at support@fermaone.com.',
    ],
  },
];

export default function LegalTermsPage() {
  const { locale } = useFerma();
  const isFr = locale !== 'en';
  return (
    <LegalDocumentShell
      activeDoc="terms"
      title={isFr ? 'Conditions Générales d’Utilisation' : 'Terms of Service'}
      subtitle={
        isFr
          ? 'Cadre contractuel d’utilisation de la plateforme FermaOne pour les exploitations agricoles et leurs équipes.'
          : 'Contractual framework governing the use of the FermaOne platform by farm organizations and their teams.'
      }
      updatedLabel={isFr ? 'Dernière mise à jour : Novembre 2026' : 'Last updated: November 2026'}
      sections={isFr ? TERMS_FR : TERMS_EN}
    />
  );
}
