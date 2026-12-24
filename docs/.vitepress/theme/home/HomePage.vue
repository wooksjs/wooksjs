<script setup lang="ts">
import CoverageSection from './CoverageSection.vue'
import EventsSection from './EventsSection.vue'
import FamilySection from './FamilySection.vue'
import HeroSection from './HeroSection.vue'
import HostSection from './HostSection.vue'
import OwnSection from './OwnSection.vue'
import SkillSection from './SkillSection.vue'
import SpeedSection from './SpeedSection.vue'
import StackSection from './StackSection.vue'
import StartSection from './StartSection.vue'
import UploadSection from './UploadSection.vue'
import './home.css'
</script>

<template>
    <div class="landing">
        <HeroSection />
        <StackSection />
        <OwnSection />
        <EventsSection />
        <HostSection />
        <UploadSection />
        <SpeedSection />
        <CoverageSection />
        <SkillSection />
        <FamilySection />
        <StartSection />
    </div>
</template>
